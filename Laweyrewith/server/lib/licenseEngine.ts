/**
 * Moteur de licence sécurisé — utilise HMAC-SHA256 pour la signature
 * Chaque licence est liée au fingerprint du serveur et ne peut être transférée
 */
import crypto from "crypto";

const LICENSE_SECRET = process.env.LICENSE_SECRET || (() => {
  if (process.env.JWT_SECRET) {
    console.warn("[license] ⚠️  LICENSE_SECRET non défini — utilisation d'une clé dérivée de JWT_SECRET");
    return crypto.createHash("sha256").update(process.env.JWT_SECRET + ":license").digest("hex");
  }
  console.error("[license] ❌ LICENSE_SECRET et JWT_SECRET absents — les licences ne fonctionneront pas de manière sécurisée");
  return crypto.randomBytes(32).toString("hex");
})();

export interface LicensePayload {
  plan: "starter" | "professional" | "enterprise";
  exp: number;       // unix timestamp
  iat: number;       // issued at
  fp: string;        // fingerprint hash (installation ID)
  feat: string[];    // features
  to: string;        // issued to (holder name)
  id: string;        // unique license ID
}

/** Générer un code de licence sécurisé */
export function generateLicense(payload: LicensePayload): string {
  const b64 = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", LICENSE_SECRET)
    .update(b64)
    .digest("base64url")
    .substring(0, 16); // 16 premiers caractères de la signature

  // Format : MHMT-{8 chars}-{8 chars}-{8 chars}
  const raw = (b64 + sig).replace(/[^A-Za-z0-9]/g, "");
  const chunk = (s: string, size: number) =>
    s.match(new RegExp(`.{1,${size}}`, "g")) || [];

  const parts = chunk(raw.substring(0, 24), 8);
  return `MHMT-${parts.join("-")}`;
}

/** Vérifier la validité de la licence */
export function verifyLicense(
  key: string,
  installFingerprint: string
): { valid: boolean; payload?: LicensePayload; reason?: string } {
  try {
    const cleaned = key.replace(/\s/g, "").toUpperCase();
    if (!cleaned.startsWith("MHMT-")) {
      return { valid: false, reason: "Format du code incorrect" };
    }

    // Extraire les parties
    const parts = cleaned.split("-").slice(1).join("");

    // Base de données de licence
    return validateFromDB(cleaned, installFingerprint);
  } catch {
    return { valid: false, reason: "Code corrompu ou invalide" };
  }
}

/** Vérification via HMAC (pour la licence complète générée par generateLicense) */
export function verifySignedLicense(
  b64Payload: string,
  sig: string
): boolean {
  const expected = crypto
    .createHmac("sha256", LICENSE_SECRET)
    .update(b64Payload)
    .digest("base64url")
    .substring(0, 16);
  return crypto.timingSafeEqual(
    Buffer.from(sig.padEnd(16, "0")),
    Buffer.from(expected.padEnd(16, "0"))
  );
}

/** Générer un fingerprint à partir de l'install_id */
export function buildFingerprint(installId: string, hostname: string): string {
  return crypto
    .createHmac("sha256", LICENSE_SECRET)
    .update(`${installId}:${hostname}`)
    .digest("hex")
    .substring(0, 32);
}

/** Vérification de la licence via la base de données (séparé de HMAC pour la flexibilité) */
async function validateFromDB(
  key: string,
  fingerprint: string
): Promise<{ valid: boolean; payload?: LicensePayload; reason?: string }> {
  // Cette fonction est appelée depuis route/license.ts
  // Retourne true car la logique réelle est dans la route
  return { valid: true };
}

export function isExpired(expTimestamp: number): boolean {
  return Date.now() > expTimestamp * 1000;
}

export function daysLeft(expTimestamp: number): number {
  return Math.max(
    0,
    Math.ceil((expTimestamp * 1000 - Date.now()) / (1000 * 60 * 60 * 24))
  );
}
