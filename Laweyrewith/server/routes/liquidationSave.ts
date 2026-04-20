/**
 * POST /api/liquidation-save
 *
 * Creates or updates a بيان التصفية (liquidation statement).
 * Protected by requireAuth middleware (applied in server/index.ts).
 */
import express from 'express';
import { z } from 'zod';
import { dbSelectOne, dbInsert, dbUpdate } from '../lib/neonDb.js';

const router = express.Router();

const nullableUuid = z.string().uuid().nullable().optional();
const nullableStr  = z.string().max(1000).nullable().optional();
const positiveNum  = z.number().finite().min(0).max(1_000_000_000);
const taxRate      = z.number().finite().min(0).max(100);

const liquidationSchema = z.object({
  client_id:             nullableUuid,
  case_id:               nullableUuid,
  letterhead_id:         nullableUuid,
  office_reference:      nullableStr,
  execution_file_number: nullableStr,
  lawyer_fees:           positiveNum,
  court_fees:            positiveNum,
  travel_fees:           positiveNum,
  tax_rate:              taxRate,
  tax_amount:            positiveNum,
  total_amount:          positiveNum,
  deposit_amount:        positiveNum,
  balance_to_client:     z.number().finite().min(-1_000_000_000).max(1_000_000_000),
  bank_account_special:  nullableStr,
  bank_account_general:  nullableStr,
  signatory_name:        nullableStr,
  signatory_cin:         nullableStr,
  notes:                 nullableStr,
  user_id:          z.never({ message: 'user_id must not be sent in body' }).optional(),
  statement_number: z.never({ message: 'statement_number is set by the server' }).optional(),
  signature_uuid:   z.never({ message: 'signature_uuid is set by the server' }).optional(),
}).strict();

const bodySchema = z.discriminatedUnion('isEdit', [
  z.object({
    isEdit: z.literal(false),
    liquidation: liquidationSchema,
  }).strict(),
  z.object({
    isEdit: z.literal(true),
    stmtId: z.string().uuid(),
    signatureUuid: z.string().uuid(),
    statementNumber: z.string().min(1).max(100),
    liquidation: liquidationSchema,
  }).strict(),
]);

router.post('/', async (req: express.Request, res: express.Response) => {
  const userId = req.user?.userId;
  if (!userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const parseResult = bodySchema.safeParse(req.body);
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
      stmtId = body.stmtId;
      signatureUuid = body.signatureUuid;
      statementNumber = body.statementNumber;

      const updated = await dbUpdate(
        'liquidation_statements',
        { id: stmtId, user_id: userId },
        body.liquidation as unknown as Record<string, unknown>,
      );
      if (updated.length === 0) {
        res.status(403).json({ error: 'Non autorisé à modifier ce relevé' });
        return;
      }
    } else {
      const seq = await dbSelectOne<{ next_accounting_number: string }>(
        `SELECT next_accounting_number($1, 'liquidation')`, [userId],
      );
      statementNumber = seq?.next_accounting_number || `${new Date().getFullYear()}-0001`;

      const stmt = await dbInsert<{ id: string; signature_uuid: string }>(
        'liquidation_statements',
        { ...body.liquidation, user_id: userId, statement_number: statementNumber },
      );
      if (!stmt) throw new Error('Failed to insert liquidation statement');
      stmtId = stmt.id;
      signatureUuid = stmt.signature_uuid;
    }

    res.json({ stmtId, signatureUuid, statementNumber });
  } catch (err: unknown) {
    console.error('[liquidation-save]', err);
    res.status(500).json({ error: 'Erreur du serveur' });
  }
});

export default router;
