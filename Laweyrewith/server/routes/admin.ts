import { Router, Request, Response } from "express";
import { isDevKey } from "../lib/devKey.js";
import { exec } from "child_process";
import { promisify } from "util";
import fs from "fs";
import path from "path";
import crypto from "crypto";

const router = Router();
const execAsync = promisify(exec);

const GITHUB_OWNER = process.env.GITHUB_OWNER || "aalilamebarki";
const GITHUB_REPO = process.env.GITHUB_REPO || "Laweyrewith";
const GITHUB_BRANCH = process.env.GITHUB_BRANCH || "main";

const DATA_DIR = path.join(process.cwd(), "data");
const LICENSES_FILE = path.join(DATA_DIR, "licenses.json");
const RELEASES_FILE = path.join(DATA_DIR, "releases.json");
const INSTALLED_VERSION_FILE = path.join(DATA_DIR, "installed_version.json");

function findGitRoot(): string {
  let dir = process.cwd();
  for (let i = 0; i < 5; i++) {
    if (fs.existsSync(path.join(dir, ".git"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

const GIT_ROOT = findGitRoot();

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

interface StoredLicense {
  key: string;
  status: "active" | "pending" | "expired" | "revoked";
  plan: string;
  holder_name: string;
  expires_at: string;
  features: string[];
  activated_at: string;
  last_checked_at: string;
  validation_failures: number;
  domain: string;
}

interface PublishedRelease {
  version: string;
  title: string;
  description: string;
  commit: string;
  published_at: string;
  published_by: string;
  changelog: string[];
}

interface InstalledVersion {
  version: string;
  installed_at: string;
  commit: string;
}

function ensureLicenseFile(): StoredLicense[] {
  try {
    ensureDataDir();
    if (!fs.existsSync(LICENSES_FILE)) {
      fs.writeFileSync(LICENSES_FILE, "[]", "utf8");
      return [];
    }
    return JSON.parse(fs.readFileSync(LICENSES_FILE, "utf8"));
  } catch {
    return [];
  }
}

function saveLicenses(licenses: StoredLicense[]): void {
  try {
    ensureDataDir();
    fs.writeFileSync(LICENSES_FILE, JSON.stringify(licenses, null, 2), "utf8");
  } catch {}
}

function loadReleases(): PublishedRelease[] {
  try {
    ensureDataDir();
    if (!fs.existsSync(RELEASES_FILE)) return [];
    return JSON.parse(fs.readFileSync(RELEASES_FILE, "utf8"));
  } catch {
    return [];
  }
}

function saveReleases(releases: PublishedRelease[]): void {
  try {
    ensureDataDir();
    fs.writeFileSync(RELEASES_FILE, JSON.stringify(releases, null, 2), "utf8");
  } catch {}
}

function getInstalledVersion(): InstalledVersion | null {
  try {
    if (!fs.existsSync(INSTALLED_VERSION_FILE)) return null;
    return JSON.parse(fs.readFileSync(INSTALLED_VERSION_FILE, "utf8"));
  } catch {
    return null;
  }
}

function setInstalledVersion(v: InstalledVersion): void {
  try {
    ensureDataDir();
    fs.writeFileSync(INSTALLED_VERSION_FILE, JSON.stringify(v, null, 2), "utf8");
  } catch {}
}

function getLatestRelease(): PublishedRelease | null {
  const releases = loadReleases();
  if (releases.length === 0) return null;
  return releases[releases.length - 1];
}

async function getLocalCommit(): Promise<string> {
  try {
    const { stdout } = await execAsync("git rev-parse HEAD 2>&1", {
      cwd: GIT_ROOT,
      timeout: 10_000,
    });
    return stdout.trim();
  } catch {
    return "unknown";
  }
}

function validateLicenseKey(
  key: string
): { valid: boolean; reason?: string; holder?: string; plan?: string } {
  const cleanKey = key.trim().toUpperCase();

  if (!/^MHMT-[A-Z0-9]{4,6}(-[A-Z0-9]{4,6}){2,3}$/.test(cleanKey)) {
    return { valid: false, reason: "Format de clé incorrect — doit commencer par MHMT-" };
  }

  const licenses = ensureLicenseFile();
  const lic = licenses.find((l) => l.key === cleanKey);

  if (!lic) {
    return { valid: false, reason: "Clé de licence non enregistrée dans le système" };
  }

  if (lic.status === "revoked") {
    lic.validation_failures = (lic.validation_failures || 0) + 1;
    lic.last_checked_at = new Date().toISOString();
    saveLicenses(licenses);
    return { valid: false, reason: "Cette licence a été révoquée" };
  }

  if (lic.status !== "active" && lic.status !== "pending") {
    return { valid: false, reason: `État de la licence : ${lic.status}` };
  }

  if (lic.expires_at && new Date(lic.expires_at) < new Date()) {
    lic.status = "expired";
    lic.last_checked_at = new Date().toISOString();
    saveLicenses(licenses);
    return { valid: false, reason: "La licence a expiré — veuillez la renouveler" };
  }

  lic.status = "active";
  lic.last_checked_at = new Date().toISOString();
  lic.validation_failures = 0;
  saveLicenses(licenses);

  return { valid: true, holder: lic.holder_name, plan: lic.plan };
}

function hasActiveLicense(): boolean {
  const licenses = ensureLicenseFile();
  return licenses.some(
    (l) =>
      l.status === "active" &&
      (!l.expires_at || new Date(l.expires_at) > new Date())
  );
}

// ─── Helper: read/write .env file ─────────────────────────────────────────
function findEnvFile(): string | null {
  const candidates = [
    path.join(process.cwd(), ".env"),
    path.join(GIT_ROOT, ".env"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function updateEnvKey(envPath: string, key: string, newValue: string): void {
  if (/[\r\n]/.test(newValue) || !/^[A-Z_][A-Z0-9_]*$/.test(key)) throw new Error("invalid env value");
  let content = fs.readFileSync(envPath, "utf8");
  const regex = new RegExp(`^(${key}=)(.*)$`, "m");
  if (regex.test(content)) {
    content = content.replace(regex, `$1${newValue}`);
  } else {
    content += `\n${key}=${newValue}`;
  }
  fs.writeFileSync(envPath, content, "utf8");
}

// POST /api/admin/change-dev-key
router.post("/change-dev-key", async (req: Request, res: Response) => {
  const { current_key, new_key } = req.body || {};

  if (!current_key || !new_key) {
    return res.status(400).json({ error: "La clé actuelle et la nouvelle sont requises" });
  }

  if (!isDevKey(current_key)) {
    return res.status(401).json({ error: "La clé actuelle est incorrecte" });
  }

  // the value is written into .env: one line of safe characters only
  if (typeof new_key !== "string" || !/^[A-Za-z0-9_\-]{16,128}$/.test(new_key.trim())) {
    return res.status(400).json({ error: "La nouvelle clé doit comporter 16 à 128 caractères (lettres, chiffres, - ou _)" });
  }

  const envPath = findEnvFile();
  if (!envPath) {
    return res.status(500).json({ error: "Fichier .env non trouvé" });
  }

  try {
    updateEnvKey(envPath, "DEV_KEY", new_key.trim());
    process.env.DEV_KEY = new_key.trim();

    // Restart PM2 with updated env after short delay
    setTimeout(async () => {
      try {
        await execAsync("pm2 restart all --update-env 2>&1", { timeout: 30_000 });
      } catch {}
    }, 1500);

    return res.json({
      success: true,
      message: "Clé développeur mise à jour avec succès — redémarrage dans quelques secondes",
    });
  } catch (err: any) {
    return res.status(500).json({ error: `Échec de mise à jour du fichier : ${err.message}` });
  }
});

router.get("/update-check", async (_req: Request, res: Response) => {
  try {
    const latestRelease = getLatestRelease();
    const installed = getInstalledVersion();

    if (!latestRelease) {
      return res.json({
        hasUpdate: false,
        installedVersion: installed?.version || "1.0.0",
        message: "Aucune version publiée pour le moment",
        deployEnabled: hasActiveLicense(),
      });
    }

    const hasUpdate = !installed || installed.version !== latestRelease.version;

    // Filter changelog: strip any items referencing developer-only content
    const DEV_ONLY_PATTERNS = [
      /dev-console/i,
      /\/dev-/i,
      /ai-consultation/i,
      /المستشار الذكي/,
      /استشارة ذكية/,
      /لوحة المطور/,
      /لوحة تحكم المطور/,
      /developer console/i,
    ];
    const filterChangelog = (items: string[] = []) =>
      items.filter(item => !DEV_ONLY_PATTERNS.some(p => p.test(item)));

    const filterText = (text: string = '') =>
      DEV_ONLY_PATTERNS.some(p => p.test(text)) ? '' : text;

    return res.json({
      hasUpdate,
      installedVersion: installed?.version || "1.0.0",
      latestVersion: latestRelease.version,
      title: filterText(latestRelease.title),
      description: filterText(latestRelease.description),
      changelog: filterChangelog(latestRelease.changelog),
      publishedAt: latestRelease.published_at,
      deployEnabled: hasActiveLicense(),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post("/publish-release", async (req: Request, res: Response) => {
  try {
    const { dev_key, version, title, description, changelog } = req.body || {};

    if (!isDevKey(dev_key)) {
      return res.status(401).json({ error: "Clé développeur incorrecte" });
    }

    if (!version || !title) {
      return res.status(400).json({ error: "Le numéro de version et le titre sont requis" });
    }

    const releases = loadReleases();
    const existing = releases.find((r) => r.version === version);
    if (existing) {
      return res.status(409).json({ error: `La version ${version} existe déjà` });
    }

    let commit = "unknown";
    try {
      commit = (await getLocalCommit()).slice(0, 7);
    } catch {}

    const release: PublishedRelease = {
      version,
      title,
      description: description || "",
      commit,
      published_at: new Date().toISOString(),
      published_by: "developer",
      changelog: Array.isArray(changelog) ? changelog : changelog ? [changelog] : [],
    };

    releases.push(release);
    saveReleases(releases);

    return res.json({
      success: true,
      message: `Version ${version} publiée — la mise à jour est visible pour les utilisateurs`,
      release,
    });
  } catch (err: any) {
    console.error("[admin/publish-release]", err.message);
    return res.status(500).json({ error: "Erreur lors de la publication de la version" });
  }
});

router.get("/releases", async (_req: Request, res: Response) => {
  try {
    const releases = loadReleases();
    const installed = getInstalledVersion();
    return res.json({ releases, installedVersion: installed?.version || null });
  } catch (err: any) {
    console.error("[admin/releases]", err.message);
    return res.status(500).json({ error: "Erreur lors de la récupération des versions" });
  }
});

router.delete("/releases/:version", async (req: Request, res: Response) => {
  try {
    const { version } = req.params;
    let releases = loadReleases();
    const before = releases.length;
    releases = releases.filter((r) => r.version !== version);
    saveReleases(releases);
    return res.json({ success: true, deleted: before - releases.length });
  } catch (err: any) {
    console.error("[admin/delete-release]", err.message);
    return res.status(500).json({ error: "Erreur lors de la suppression de la version" });
  }
});

router.post("/deploy", async (req: Request, res: Response) => {
  // Disabled (decision D-001): the server is updated only by the GitHub "Deploy" workflow (Run workflow),
  // never by a git pull / npm install started from the web interface.
  if (process.env.ALLOW_WEB_DEPLOY !== "true") {
    return res.status(410).json({ error: "التحديث يتم عبر GitHub (زر Run workflow) / Mise à jour via GitHub uniquement" });
  }
  const { license_key, dev_key } = req.body || {};

  const isDevKeyValid = isDevKey(dev_key);

  if (!isDevKeyValid && !license_key) {
    return res.status(400).json({ error: "La clé développeur ou la clé de licence est requise pour la mise à jour" });
  }

  let validation: { valid: boolean; reason?: string; holder?: string; plan?: string };
  if (isDevKeyValid) {
    validation = { valid: true, holder: "Développeur", plan: "developer" };
  } else {
    validation = validateLicenseKey(license_key);
    if (!validation.valid) {
      return res.status(401).json({ error: validation.reason });
    }
  }

  const latestRelease = getLatestRelease();
  const installed = getInstalledVersion();

  // If not dev, require a published release
  if (!isDevKeyValid) {
    if (!latestRelease) {
      return res.json({ status: "up_to_date", message: "Aucune version publiée pour la mise à jour" });
    }
    if (installed && installed.version === latestRelease.version) {
      return res.json({ status: "up_to_date", message: "La version actuelle est la dernière" });
    }
  }

  const log: string[] = [];
  log.push(`✓ Authentifié — ${validation.holder} (${validation.plan})`);
  log.push(`⬆ Récupération du dernier code depuis GitHub${latestRelease ? ` — version ${latestRelease.version}` : ''}...`);

  try {
    const { stdout: pullOut, stderr: pullErr } = await execAsync(
      "git pull origin main 2>&1",
      { cwd: GIT_ROOT, timeout: 60_000 }
    );
    const pullOutput = pullOut || pullErr || "";
    log.push(`git pull:\n${pullOutput.trim()}`);

    try {
      const { stdout: npmOut } = await execAsync(
        "npm install --legacy-peer-deps --silent 2>&1",
        { cwd: process.cwd(), timeout: 120_000 }
      );
      log.push(`npm install:\n${npmOut.trim() || "Terminé"}`);
    } catch (e: any) {
      log.push(`npm install (avertissement): ${e.message}`);
    }

    try {
      const { stdout: buildOut } = await execAsync(
        "npx vite build 2>&1",
        { cwd: process.cwd(), timeout: 120_000 }
      );
      log.push(`vite build:\n${buildOut.trim() || "Terminé"}`);
    } catch (e: any) {
      log.push(`vite build (avertissement): ${e.message}`);
    }

    try {
      const { stdout: pipOut } = await execAsync(
        "pip install -r scraper/requirements.txt -q 2>&1",
        { cwd: GIT_ROOT, timeout: 120_000 }
      );
      log.push(`pip install:\n${pipOut.trim() || "Terminé"}`);
    } catch (e: any) {
      log.push(`pip install (avertissement): ${e.message}`);
    }

    let newCommit = "unknown";
    try { newCommit = (await getLocalCommit()).slice(0, 7); } catch {}

    const installedVer = latestRelease?.version || installed?.version || "dev";
    setInstalledVersion({
      version: installedVer,
      installed_at: new Date().toISOString(),
      commit: newCommit,
    });

    log.push(`✓ Code mis à jour avec succès${latestRelease ? ` — version ${latestRelease.version}` : ''}`);
    log.push("Redémarrage dans 3 secondes...");

    res.json({
      status: "updated",
      message: `Mise à jour réussie${latestRelease ? ` vers la version ${latestRelease.version}` : ''} — جاري إعادة التشغيل...`,
      version: installedVer,
      restarted: true,
      log,
    });

    setTimeout(async () => {
      try {
        await execAsync("pm2 restart all 2>&1", { timeout: 30_000 });
      } catch {}
    }, 3000);
  } catch (err: any) {
    log.push(`Erreur : ${err.message}`);
    return res.status(500).json({ error: err.message, log });
  }
});

router.get("/deploy/status", async (_req: Request, res: Response) => {
  try {
    const installed = getInstalledVersion();
    const latestRelease = getLatestRelease();
    let commit = "unknown";
    let branch = "unknown";
    let lastCommitMsg = "";

    try {
      const { stdout: hashOut } = await execAsync(
        "git rev-parse --short HEAD 2>&1",
        { cwd: GIT_ROOT, timeout: 10_000 }
      );
      commit = hashOut.trim();
    } catch {}

    try {
      const { stdout: branchOut } = await execAsync(
        "git branch --show-current 2>&1",
        { cwd: GIT_ROOT, timeout: 10_000 }
      );
      branch = branchOut.trim();
    } catch {}

    try {
      const { stdout: logOut } = await execAsync(
        "git log -1 --format='%s | %ar' 2>&1",
        { cwd: GIT_ROOT, timeout: 10_000 }
      );
      lastCommitMsg = logOut.trim().replace(/'/g, "");
    } catch {}

    return res.json({
      commit,
      branch,
      last_commit: lastCommitMsg,
      deploy_enabled: hasActiveLicense(),
      installed_version: installed?.version || null,
      latest_release: latestRelease?.version || null,
      has_pending_update: latestRelease
        ? !installed || installed.version !== latestRelease.version
        : false,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.get("/licenses", async (_req: Request, res: Response) => {
  try {
    const licenses = ensureLicenseFile();
    const safe = licenses.map((l) => ({
      key_preview: l.key.substring(0, 9) + "****",
      key: l.key,
      status: l.status,
      plan: l.plan,
      holder_name: l.holder_name,
      domain: l.domain,
      expires_at: l.expires_at,
      last_checked_at: l.last_checked_at,
      validation_failures: l.validation_failures,
      days_left: l.expires_at
        ? Math.max(0, Math.ceil((new Date(l.expires_at).getTime() - Date.now()) / 86400000))
        : null,
    }));
    res.json({ licenses: safe });
  } catch (err: any) {
    console.error("[admin/licenses]", err.message);
    return res.status(500).json({ error: "Erreur lors de la récupération des licences" });
  }
});

const PLAN_FEATURES: Record<string, string[]> = {
  starter: [
    "cases", "clients", "billing", "documents", "updates",
    "tasks", "sessions", "deadlines", "letterheads", "users",
  ],
  professional: [
    "cases", "clients", "billing", "documents", "updates",
    "tasks", "sessions", "deadlines", "letterheads", "users",
    "reports", "analytics", "ai", "articles", "newsletter",
    "seo", "audit", "cassation", "mobile",
  ],
  enterprise: [
    "cases", "clients", "billing", "documents", "updates",
    "tasks", "sessions", "deadlines", "letterheads", "users",
    "reports", "analytics", "ai", "articles", "newsletter",
    "seo", "audit", "cassation", "mobile",
  ],
};

router.post("/licenses/generate", async (req: Request, res: Response) => {
  try {
    const {
      holder_name = "Client",
      plan = "professional",
      days_valid = 365,
      domain = "",
    } = req.body;

    const features = PLAN_FEATURES[plan as string] ?? PLAN_FEATURES.professional;

    const id = crypto.randomBytes(6).toString("hex").toUpperCase().substring(0, 12);
    const chunks = id.match(/.{1,4}/g) || [];
    const key = `MHMT-${chunks.join("-")}`;
    const expires_at = new Date(Date.now() + days_valid * 86400000).toISOString();

    const licenses = ensureLicenseFile();
    licenses.push({
      key,
      status: "active",
      plan,
      holder_name,
      expires_at,
      features,
      activated_at: new Date().toISOString(),
      last_checked_at: new Date().toISOString(),
      validation_failures: 0,
      domain,
    });
    saveLicenses(licenses);

    res.json({ success: true, key, plan, holder_name, expires_at, days_valid, features });
  } catch (err: any) {
    console.error("[admin/licenses-generate]", err.message);
    return res.status(500).json({ error: "Erreur lors de la création de la licence" });
  }
});

router.post("/licenses/:key/revoke", async (req: Request, res: Response) => {
  try {
    const { key } = req.params;
    const licenses = ensureLicenseFile();
    const lic = licenses.find((l) => l.key === key.toUpperCase());
    if (!lic) return res.status(404).json({ error: "Licence non trouvée" });
    lic.status = "revoked";
    saveLicenses(licenses);
    res.json({ success: true, key: lic.key, holder_name: lic.holder_name });
  } catch (err: any) {
    console.error("[admin/licenses-revoke]", err.message);
    return res.status(500).json({ error: "Erreur lors de la révocation de la licence" });
  }
});

router.post("/licenses/:key/renew", async (req: Request, res: Response) => {
  try {
    const { key } = req.params;
    const { days = 365 } = req.body;
    const licenses = ensureLicenseFile();
    const lic = licenses.find((l) => l.key === key.toUpperCase());
    if (!lic) return res.status(404).json({ error: "Licence non trouvée" });
    lic.status = "active";
    lic.expires_at = new Date(Date.now() + days * 86400000).toISOString();
    lic.validation_failures = 0;
    saveLicenses(licenses);
    res.json({ success: true, key: lic.key, holder_name: lic.holder_name, expires_at: lic.expires_at });
  } catch (err: any) {
    console.error("[admin/licenses-renew]", err.message);
    return res.status(500).json({ error: "Erreur lors du renouvellement de la licence" });
  }
});

router.delete("/licenses/:key", async (req: Request, res: Response) => {
  try {
    const { key } = req.params;
    let licenses = ensureLicenseFile();
    const before = licenses.length;
    licenses = licenses.filter((l) => l.key !== key.toUpperCase());
    saveLicenses(licenses);
    res.json({ success: true, deleted: before - licenses.length });
  } catch (err: any) {
    console.error("[admin/licenses-delete]", err.message);
    return res.status(500).json({ error: "Erreur lors de la suppression de la licence" });
  }
});

export default router;
