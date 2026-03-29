/**
 * POST /api/fee-statement-save
 *
 * Protected by requireAuth middleware (applied in server/index.ts).
 * req.user is guaranteed to be set when this handler runs.
 *
 * Uses the service-role key to bypass RLS — needed for users without an
 * office assignment (NULL = NULL is false in SQL so office-based RLS blocks
 * INSERT into fee_statement_cases / fee_statement_items for those users).
 *
 * userId is always taken from the verified JWT — never from the request body.
 */

import express from 'express';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

const router = express.Router();

const SUPABASE_URL         = process.env.VITE_SUPABASE_URL || '';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';

function adminClient() {
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
    auth: { persistSession: false },
  });
}

const nullableUuid = z.string().uuid().nullable().optional();
const nullableStr  = z.string().max(1000).nullable().optional();
const positiveNum  = z.number().finite().min(0).max(1_000_000_000);
const taxRate      = z.number().finite().min(0).max(100);

const feeStatementSchema = z.object({
  client_id:              nullableUuid,
  case_id:                nullableUuid,
  letterhead_id:          nullableUuid,
  power_of_attorney_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  lawyer_fees:            positiveNum,
  tax_rate:               taxRate,
  tax_amount:             positiveNum,
  subtotal:               positiveNum,
  total_amount:           positiveNum,
  notes:                  nullableStr,
  // Deny any attempt to override sensitive server-set fields
  user_id:          z.never({ message: 'user_id must not be sent in body' }).optional(),
  statement_number: z.never({ message: 'statement_number is set by the server' }).optional(),
  signature_uuid:   z.never({ message: 'signature_uuid is set by the server' }).optional(),
}).strict();

const caseItemSchema = z.object({
  case_id:      z.string().uuid(),
  lawyer_fees:  positiveNum,
  tax_rate:     taxRate,
  tax_amount:   positiveNum,
  subtotal:     positiveNum,
  total_amount: positiveNum,
}).strict();

const lineItemSchema = z.object({
  case_id:     z.string().uuid(),
  description: z.string().min(1).max(500),
  amount:      positiveNum,
  sort_order:  z.number().int().min(0).max(9999),
}).strict();

const accountingEntrySchema = z.object({
  client_id:   nullableUuid,
  description: z.string().min(1).max(1000),
  amount_ht:   positiveNum,
  tax_amount:  positiveNum,
  amount_ttc:  positiveNum,
  // Deny server-set fields
  user_id:      z.never({ message: 'user_id must not be sent in body' }).optional(),
  entry_number: z.never({ message: 'entry_number is set by the server' }).optional(),
  entry_type:   z.never({ message: 'entry_type is set by the server' }).optional(),
  reference_id: z.never({ message: 'reference_id is set by the server' }).optional(),
}).strict();

const feeStatementBodySchema = z.discriminatedUnion('isEdit', [
  z.object({
    isEdit:          z.literal(false),
    feeStatement:    feeStatementSchema,
    cases:           z.array(caseItemSchema).max(500),
    items:           z.array(lineItemSchema).max(1000),
    accountingEntry: accountingEntrySchema,
  }).strict(),
  z.object({
    isEdit:          z.literal(true),
    stmtId:          z.string().uuid(),
    signatureUuid:   z.string().uuid(),
    statementNumber: z.string().min(1).max(100),
    feeStatement:    feeStatementSchema,
    cases:           z.array(caseItemSchema).max(500),
    items:           z.array(lineItemSchema).max(1000),
    accountingEntry: accountingEntrySchema,
  }).strict(),
]);

router.post('/', async (req: express.Request, res: express.Response) => {
  const userId = req.user?.userId;
  if (!userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const parseResult = feeStatementBodySchema.safeParse(req.body);
  if (!parseResult.success) {
    const issues = parseResult.error.issues.map(i => `${i.path.join('.')}: ${i.message}`);
    res.status(400).json({ error: 'بيانات غير صالحة', details: issues });
    return;
  }

  const body = parseResult.data;
  const admin = adminClient();
  let stmtId: string;
  let signatureUuid: string;
  let statementNumber: string;

  try {
    if (body.isEdit) {
      stmtId          = body.stmtId;
      signatureUuid   = body.signatureUuid;
      statementNumber = body.statementNumber;

      const { error: updErr } = await admin
        .from('fee_statements')
        .update(body.feeStatement)
        .eq('id', stmtId)
        .eq('user_id', userId);
      if (updErr) throw updErr;

      await admin.from('fee_statement_cases').delete().eq('fee_statement_id', stmtId);
      await admin.from('fee_statement_items').delete().eq('fee_statement_id', stmtId);
    } else {
      const { feeStatement } = body;
      const { data: seqNumber, error: seqError } = await admin
        .rpc('next_accounting_number', { _user_id: userId, _type: 'fee_statement' });
      if (seqError) throw seqError;
      statementNumber = seqNumber as string;

      const { data: stmt, error: insErr } = await admin
        .from('fee_statements')
        .insert({ ...body.feeStatement, user_id: userId, statement_number: statementNumber })
        .select('id, signature_uuid')
        .single();
      if (insErr) throw insErr;
      stmtId        = (stmt as { id: string; signature_uuid: string }).id;
      signatureUuid = (stmt as { id: string; signature_uuid: string }).signature_uuid;
    }

    const { cases, items, accountingEntry } = body;

    if (cases.length > 0) {
      const { error: caseErr } = await admin
        .from('fee_statement_cases')
        .insert(cases.map(c => ({ ...c, fee_statement_id: stmtId })));
      if (caseErr) throw caseErr;
    }

    if (items.length > 0) {
      const { error: itemErr } = await admin
        .from('fee_statement_items')
        .insert(items.map(i => ({ ...i, fee_statement_id: stmtId })));
      if (itemErr) throw itemErr;
    }

    if (body.isEdit) {
      await admin
        .from('accounting_entries')
        .update(accountingEntry)
        .eq('reference_id', stmtId)
        .eq('entry_type', 'fee_statement');
    } else {
      await admin.from('accounting_entries').insert({
        ...accountingEntry,
        user_id:      userId,
        entry_number: statementNumber,
        entry_type:   'fee_statement',
        reference_id: stmtId,
      });
    }

    res.json({ stmtId, signatureUuid, statementNumber });
  } catch (err: unknown) {
    console.error('[fee-statement-save]', err);
    res.status(500).json({ error: 'خطأ في الخادم' });
  }
});

export default router;
