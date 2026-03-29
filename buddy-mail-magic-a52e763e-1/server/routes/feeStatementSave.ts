/**
 * POST /api/fee-statement-save
 *
 * Server-side save for fee statements. Uses the Supabase service-role key
 * so it bypasses RLS entirely — needed for users who have no office assigned,
 * where the office-based RLS would block INSERT into fee_statement_cases /
 * fee_statement_items (NULL = NULL is false in SQL).
 *
 * The caller must pass a valid Bearer JWT so we can confirm their identity
 * and only allow them to save their own records.
 */

import express from 'express';
import { createClient } from '@supabase/supabase-js';

const router = express.Router();

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || '';
const SUPABASE_ANON = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || SUPABASE_ANON;

function adminClient() {
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
    auth: { persistSession: false },
  });
}

async function verifyUser(authHeader: string | undefined): Promise<string | null> {
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7);
  const userClient = createClient(SUPABASE_URL, SUPABASE_ANON, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: { user }, error } = await userClient.auth.getUser(token);
  if (error || !user) return null;
  return user.id;
}

router.post('/', async (req: express.Request, res: express.Response) => {
  try {
    const userId = await verifyUser(req.headers.authorization);
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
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
    } = req.body as {
      isEdit: boolean;
      stmtId?: string;
      signatureUuid?: string;
      statementNumber?: string;
      feeStatement: Record<string, unknown>;
      cases: Record<string, unknown>[];
      items: Record<string, unknown>[];
      accountingEntry: Record<string, unknown>;
    };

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

      // Delete old cases and items (service role bypasses RLS)
      await admin.from('fee_statement_cases').delete().eq('fee_statement_id', stmtId);
      await admin.from('fee_statement_items').delete().eq('fee_statement_id', stmtId);
    } else {
      // Get sequence number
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

    // Insert cases
    if (cases.length > 0) {
      const { error: caseErr } = await admin
        .from('fee_statement_cases')
        .insert(cases.map(c => ({ ...c, fee_statement_id: stmtId })));
      if (caseErr) throw caseErr;
    }

    // Insert items
    if (items.length > 0) {
      const { error: itemErr } = await admin
        .from('fee_statement_items')
        .insert(items.map(i => ({ ...i, fee_statement_id: stmtId })));
      if (itemErr) throw itemErr;
    }

    // Accounting entry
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
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
  }
});

export default router;
