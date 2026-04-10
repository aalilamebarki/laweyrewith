/**
 * POST /api/fee-statement-save
 *
 * Protected by requireAuth middleware (applied in server/index.ts).
 * req.user is guaranteed to be set when this handler runs.
 *
 * Uses Neon PostgreSQL directly — no Supabase REST API.
 */

import express from 'express';
import { z } from 'zod';
import { dbSelectOne, dbInsert, dbUpdate, dbDelete, dbQuery } from '../lib/neonDb.js';

const router = express.Router();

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
    res.status(400).json({ error: 'Données invalides', details: issues });
    return;
  }

  const body = parseResult.data;
  let stmtId: string;
  let signatureUuid: string;
  let statementNumber: string;

  try {
    if (body.isEdit) {
      stmtId          = body.stmtId;
      signatureUuid   = body.signatureUuid;
      statementNumber = body.statementNumber;

      const updated = await dbUpdate("fee_statements", { id: stmtId, user_id: userId }, body.feeStatement as any);
      if (updated.length === 0) {
        res.status(403).json({ error: 'Non autorisé à modifier ce relevé' });
        return;
      }
      await dbDelete("fee_statement_cases", { fee_statement_id: stmtId });
      await dbDelete("fee_statement_items", { fee_statement_id: stmtId });
    } else {
      const seqResult = await dbSelectOne<{ next_accounting_number: string }>(
        `SELECT next_accounting_number($1, 'fee_statement')`, [userId]
      );
      statementNumber = seqResult?.next_accounting_number || `${new Date().getFullYear()}-0001`;

      const stmt = await dbInsert<{ id: string; signature_uuid: string }>(
        "fee_statements",
        { ...body.feeStatement, user_id: userId, statement_number: statementNumber }
      );
      if (!stmt) throw new Error("Failed to insert fee statement");
      stmtId        = stmt.id;
      signatureUuid = stmt.signature_uuid;
    }

    const { cases, items, accountingEntry } = body;

    for (const c of cases) {
      await dbInsert("fee_statement_cases", { ...c, fee_statement_id: stmtId });
    }

    for (const item of items) {
      await dbInsert("fee_statement_items", { ...item, fee_statement_id: stmtId });
    }

    if (body.isEdit) {
      await dbUpdate("accounting_entries",
        { reference_id: stmtId, entry_type: 'fee_statement', user_id: userId },
        accountingEntry as any
      );
    } else {
      await dbInsert("accounting_entries", {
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
    res.status(500).json({ error: 'Erreur du serveur' });
  }
});

export default router;
