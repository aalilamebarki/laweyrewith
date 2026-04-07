import crypto from "crypto";
import https from "https";

const KEY = Buffer.from("q6KGnnv7VXVSA4pDotDyWNx8ca5mKxWkn0eL784GxKQ=", "base64");
const IV = Buffer.from("k3vi7ZFUB8/XSID2AXEwug==", "base64");
const BASE = "https://www.mahakim.ma/middleware/api";
const REQUEST_TIMEOUT_MS = 10000;

export function encrypt(text: string): string {
  const cipher = crypto.createCipheriv("aes-256-cbc", KEY, IV);
  let encrypted = cipher.update(text, "utf8");
  encrypted = Buffer.concat([encrypted, cipher.final()]);
  return encodeURIComponent(encrypted.toString("base64"));
}

export function decrypt(encData: string): string {
  const decipher = crypto.createDecipheriv("aes-256-cbc", KEY, IV);
  let decrypted = decipher.update(Buffer.from(encData, "base64"), undefined, "utf8");
  decrypted += decipher.final("utf8");
  return decrypted;
}

function apiGet(path: string): Promise<any> {
  return new Promise((resolve, reject) => {
    const url = `${BASE}/${path}`;
    const req = https.get(
      url,
      { headers: { Authorization: "Bearer test" }, timeout: REQUEST_TIMEOUT_MS },
      (res) => {
        let data = "";
        res.on("data", (chunk: string) => (data += chunk));
        res.on("end", () => {
          if (res.statusCode === 200 && data) {
            try {
              const parsed = JSON.parse(data);
              const val = parsed.data?.value || parsed.data;
              if (val) {
                try {
                  resolve(JSON.parse(decrypt(val)));
                } catch {
                  resolve(decrypt(val));
                }
              } else {
                resolve(parsed);
              }
            } catch {
              reject(new Error("Failed to parse API response"));
            }
          } else if (res.statusCode === 204) {
            resolve([]);
          } else {
            reject(new Error(`API returned ${res.statusCode}`));
          }
        });
      }
    );
    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("Request to mahakim.ma timed out"));
    });
  });
}

export async function getAppealCourts(mark: string): Promise<any[]> {
  return apiGet(`SuiviDossiers/ListeJuridictions2Instance?CodeD=${encrypt(mark)}`);
}

export async function getFirstInstanceCourts(mark: string, appealCourtId: string): Promise<any[]> {
  return apiGet(
    `SuiviDossiers/Juridictions1Instance?CodeD=${encrypt(mark)}&idJur2Ins=${encrypt(appealCourtId)}`
  );
}

export async function searchCase(
  mark: string,
  year: string,
  numero: string,
  courtId: string
): Promise<any> {
  const fullNum = year + mark + numero;
  return apiGet(
    `SuiviDossiers/CarteDossier?numeroCompletDossier=${encrypt(fullNum)}&idJuridiction=${encrypt(courtId)}`
  );
}

export async function getCaseParties(dossierId: string, affaire: string): Promise<any[]> {
  return apiGet(
    `SuiviDossiers/ListeParties?idDoss=${encrypt(dossierId)}&typeaffaire=${encrypt(affaire)}`
  );
}

export async function getCaseDecisions(dossierId: string, affaire: string): Promise<any[]> {
  return apiGet(
    `SuiviDossiers/ListeDicisions?idDossiers=${encrypt(dossierId)}&typeaffaire=${encrypt(affaire)}`
  );
}

export async function getCaseAttorneys(
  partieId: string,
  typePersonne: string,
  affaire: string
): Promise<string[]> {
  const result = await apiGet(
    `SuiviDossiers/ListeAvocats?idPar=${encrypt(partieId)}&typePersonne=${encrypt(typePersonne)}&typeaffaire=${encrypt(affaire)}`
  );
  return Array.isArray(result) ? result : [];
}

export async function getCaseHuissiers(
  partieId: string,
  typePersonne: string,
  affaire: string
): Promise<string[]> {
  const result = await apiGet(
    `SuiviDossiers/ListeHuissiers?idPar=${encrypt(partieId)}&typePersonne=${encrypt(typePersonne)}&typeaffaire=${encrypt(affaire)}`
  );
  return Array.isArray(result) ? result : [];
}

export async function getCaseMandataires(
  partieId: string,
  typePersonne: string,
  affaire: string
): Promise<string[]> {
  const result = await apiGet(
    `SuiviDossiers/ListeMandataires?idPar=${encrypt(partieId)}&typePersonne=${encrypt(typePersonne)}&typeaffaire=${encrypt(affaire)}`
  );
  return Array.isArray(result) ? result : [];
}

export async function getCaseRepresentants(
  partieId: string,
  typePersonne: string,
  affaire: string
): Promise<string[]> {
  const result = await apiGet(
    `SuiviDossiers/ListeRepresentants?idPar=${encrypt(partieId)}&typePersonne=${encrypt(typePersonne)}&typeaffaire=${encrypt(affaire)}`
  );
  return Array.isArray(result) ? result : [];
}

export async function getCaseDeposits(dossierId: string, affaire: string): Promise<any[]> {
  return apiGet(
    `SuiviDossiers/ListeDepotsDossier?idDoss=${encrypt(dossierId)}&typeaffaire=${encrypt(affaire)}`
  );
}

export async function getRelatedCases(dossierId: string, affaire: string): Promise<any[]> {
  const result = await apiGet(
    `SuiviDossiers/ListeDossiersAttache?Dossier=${encrypt(dossierId)}&typeaffaire=${encrypt(affaire)}`
  );
  return Array.isArray(result) ? result : [];
}

export async function getCaseExpertises(dossierId: string, affaire: string): Promise<any[]> {
  return apiGet(
    `SuiviDossiers/ListeExpertisesJudiciaire?idDossiers=${encrypt(dossierId)}&typeaffaire=${encrypt(affaire)}`
  );
}
