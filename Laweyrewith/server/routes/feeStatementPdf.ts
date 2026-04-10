/**
 * GET /api/fee-statement-pdf/:uuid
 *
 * Public endpoint — no auth required.
 * Serves the stored fee-statement PDF for a given signature_uuid.
 *
 * DB lookup uses Neon. File served from local filesystem (uploads/invoices/).
 */
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { dbSelectOne } from '../lib/neonDb.js';

const router = express.Router();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INVOICES_DIR = path.resolve(__dirname, '../../uploads/invoices');

fs.mkdirSync(INVOICES_DIR, { recursive: true });

router.get('/:uuid', async (req: express.Request, res: express.Response) => {
  const { uuid } = req.params;

  if (!uuid || !/^[0-9a-f-]{36}$/i.test(uuid)) {
    res.status(400).send('Code invalide');
    return;
  }

  try {
    const row = await dbSelectOne(
      `SELECT statement_number, pdf_path FROM fee_statements WHERE signature_uuid=$1 LIMIT 1`,
      [uuid]
    );

    if (!row) {
      res.status(404).send('Relevé d\'honoraires non trouvé');
      return;
    }

    const { pdf_path, statement_number } = row as { statement_number: string; pdf_path: string | null };

    if (!pdf_path) {
      res.status(404).send('Fichier PDF pas encore disponible — veuillez contacter l\'avocat');
      return;
    }

    const fileName = path.basename(pdf_path);
    const filePath = path.join(INVOICES_DIR, fileName);

    if (!fs.existsSync(filePath)) {
      res.status(404).send('Impossible de charger le relevé d\'honoraires');
      return;
    }

    const pdfBuffer = fs.readFileSync(filePath);

    res.set({
      'Content-Type':           'application/pdf',
      'Content-Disposition':    `inline; filename="releve-honoraires-${statement_number}.pdf"`,
      'Content-Length':         pdfBuffer.length.toString(),
      'Cache-Control':          'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options':        'SAMEORIGIN',
    });
    res.send(pdfBuffer);

  } catch (err) {
    console.error('[feeStatementPdf]', err instanceof Error ? err.message : String(err));
    res.status(500).send('Erreur du serveur');
  }
});

export default router;
