/**
 * Empreinte d'installation — créée une seule fois et stockée en base de données
 * Lie la licence à ce serveur spécifiquement
 */
import crypto from "crypto";
import os from "os";
import { dbQuery } from "./neonDb.js";

let _cachedFingerprint: string | null = null;
let _cachedInstallId: string | null = null;

/** Obtenir l'install_id depuis la DB ou le créer */
export async function getOrCreateInstallId(): Promise<string> {
  if (_cachedInstallId) return _cachedInstallId;

  const r = await dbQuery(
    `SELECT install_id FROM site_settings ORDER BY created_at ASC LIMIT 1`
  );

  if (r.rows.length > 0 && r.rows[0].install_id) {
    _cachedInstallId = r.rows[0].install_id;
    return _cachedInstallId!;
  }

  // Créer un nouvel install_id
  const newId = crypto.randomUUID();
  await dbQuery(
    `UPDATE site_settings SET install_id = $1 WHERE id = (SELECT id FROM site_settings LIMIT 1)`,
    [newId]
  );
  _cachedInstallId = newId;
  return newId;
}

/** Construire le fingerprint à partir de l'install_id + infos serveur */
export async function getFingerprint(): Promise<string> {
  if (_cachedFingerprint) return _cachedFingerprint;

  const installId = await getOrCreateInstallId();
  const hostname = os.hostname();
  const secret =
    process.env.LICENSE_SECRET ||
    (process.env.JWT_SECRET ? crypto.createHmac("sha256", process.env.JWT_SECRET).update("license-fp").digest("hex") : crypto.randomBytes(32).toString("hex"));

  _cachedFingerprint = crypto
    .createHmac("sha256", secret)
    .update(`${installId}:${hostname}:muhama-dhakiya`)
    .digest("hex")
    .substring(0, 32);

  return _cachedFingerprint;
}

/** Le système est-il configuré ? */
export async function isSystemSetup(): Promise<boolean> {
  try {
    const r = await dbQuery(
      `SELECT setup_complete FROM site_settings ORDER BY created_at ASC LIMIT 1`
    );
    return r.rows.length > 0 && r.rows[0].setup_complete === true;
  } catch {
    return false;
  }
}

/** Marquer le système comme configuré */
export async function markSetupComplete(): Promise<void> {
  _cachedFingerprint = null; // reset cache
  await dbQuery(
    `UPDATE site_settings SET setup_complete = true WHERE id = (SELECT id FROM site_settings LIMIT 1)`
  );
}
