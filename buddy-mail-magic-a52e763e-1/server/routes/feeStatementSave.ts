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

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || '';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

function adminClient() {
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
    auth: { persistSession: false },
  });
}

// ── Zod schemas ──────────────────────────────────────────────────────────────

const FeeStatementSchema = z.object({
  client_id:             z.string().uuid().optional(),
  case_id:               z.string().uuid().nullish(),
  power_of_attorney_date: z.string().nullish(),
  lawyer_fees:           z.number().min(0).max(100_000_000),
  total_amount:          z.number().min(0).max(100_000_000),
  tax_amount:            z.number().min(0).max(100_000_000),
  tax_rate:              z.number().min(0).max(100),
  notes:                 z.string().max(2000).nullish(),
  letterhead_id:         z.string().uuid().nullish(),
  // Deny any attempt to override sensitive server-set fields
  user_id:               z.never({ message: 'user_id must not be sent in body' }).optional(),
  statement_number:      z.never({ message: 'statement_number is set by the server' }).optional(),
  signature_uuid:        z.never({ message: 'signature_uuid is set by the server' }).optional(),
}).passthrough();

const CaseSchema = z.object({
  case_id:     z.string().uuid(),
  lawyer_fees: z.number().min(0).max(100_000_000),
}).passthrough();

const ItemSchema = z.object({
  description: z.string().max(500),
  amount:      z.number().min(0).max(100_000_000),
  case_id:     z.string().uuid().nullish(),
}).passthrough();

const AccountingEntrySchema = z.object({
  amount:           z.number().min(0).max(100_000_000),
  description:      z.string().max(500).optional(),
  debit_account:    z.string().max(50).optional(),
  credit_account:   z.string().max(50).optional(),
  // Deny server-set fields
  user_id:          z.never({ message: 'user_id must not be sent in body' }).optional(),
  entry_number:     z.never({ message: 'entry_number is set by the server' }).optional(),
  entry_type:       z.never({ message: 'entry_type is set by the server' }).optional(),
  reference_id:     z.never({ message: 'reference_id is set by the server' }).optional(),
}).passthrough();

const RequestBodySchema = z.object({
  isEdit:          z.boolean(),
  stmtId:          z.string().uuid().optional(),
  signatureUuid:   z.string().uuid().optional(),
  statementNumber: z.string().max(50).optional(),
  feeStatement:    FeeStatementSchema,
  cases:           z.array(CaseSchema).max(100),
  items:           z.array(ItemSchema).max(500),
  accountingEntry: AccountingEntrySchema,
});

// ── Route handler ────────────────────────────────────────────────────────────

router.post('/', async (req: express.Request, res: express.Response) => {
  try {
    // req.user is set by requireAuth middleware in server/index.ts
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    // Validate and parse request body
    const parseResult = RequestBodySchema.safeParse(req.body);
    if (!parseResult.success) {
      const issues = parseResult.error.issues.map(i => `${i.path.join('.')}: ${i.message}`);
      res.status(400).json({ error: 'بيانات غير صالحة', details: issues });
      return;
    }

    const {
      isEdit,
      stmtId: editStmtId,
      signatureUuid: editSignatureUuid,
      statementNumber: editStatementNumber,
      feeStatement,
      cases,
      items,
      accountingEntry,
    } = parseResult.data;

    const admin = adminClient();
    let stmtId: string;
    let signatureUuid: string;
    let statementNumber: string;

    if (isEdit) {
      if (!editStmtId) {
        res.status(400).json({ error: 'stmtId required for edit' });
        return;
      }
      stmtId = editStmtId;
      signatureUuid = editSignatureUuid!;
      statementNumber = editStatementNumber!;

      const { error: updErr } = await admin
        .from('fee_statements')
        .update(feeStatement)
        .eq('id', stmtId)
        .eq('user_id', userId);
      if (updErr) throw updErr;

      await admin.from('fee_statement_cases').delete().eq('fee_statement_id', stmtId);
      await admin.from('fee_statement_items').delete().eq('fee_statement_id', stmtId);
    } else {
      const { data: seqNumber, error: seqError } = await admin
        .rpc('next_accounting_number', { _user_id: userId, _type: 'fee_statement' });
      if (seqError) throw seqError;
      statementNumber = seqNumber as string;

      const { data: stmt, error: insErr } = await admin
        .from('fee_statements')
        .insert({ ...feeStatement, user_id: userId, statement_number: statementNumber })
        .select('id, signature_uuid')
        .single();
      if (insErr) throw insErr;
      stmtId = (stmt as { id: string; signature_uuid: string }).id;
      signatureUuid = (stmt as { id: string; signature_uuid: string }).signature_uuid;
    }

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

    if (isEdit) {
      await admin
        .from('accounting_entries')
        .update(accountingEntry)
        .eq('reference_id', stmtId)
        .eq('entry_type', 'fee_statement');
    } else {
      await admin.from('accounting_entries').insert({
        ...accountingEntry,
        user_id: userId,
        entry_number: statementNumber,
        entry_type: 'fee_statement',
        reference_id: stmtId,
      });
    }

    res.json({ stmtId, signatureUuid, statementNumber });
  } catch (err: unknown) {
    console.error('[fee-statement-save]', err);
    res.status(500).json({ error: 'حدث خطأ في الخادم — يرجى المحاولة لاحقاً' });
  }
});

export default router;
