/**
 * tlsChainFix.ts — complete a server's incomplete TLS certificate chain, like a browser does.
 *
 * Why: www.mahakim.ma sends only its own certificate, without the intermediate
 * ("Sectigo Public Server Authentication CA OV R36"). Browsers fetch the missing piece from the
 * address written in the certificate (AIA "CA Issuers"), so the site opens normally; Node.js and
 * curl do not, so every request from the server failed with UNABLE_TO_VERIFY_LEAF_SIGNATURE and the
 * court-portal sync never got data (probe-mahakim.yml, 2026-12-30).
 *
 * What it does (the fetching code in mahakim.ts is unchanged):
 *  1. connects once without verification only to READ the certificate the site sends;
 *  2. downloads each missing issuer from the AIA address, at most 3 levels;
 *  3. accepts it only if its signature on the certificate below is valid, it is a CA, it is in date,
 *     and the chain ends at a root Node.js already trusts — otherwise it adds nothing;
 *  4. adds the verified intermediates to the default trusted list (roots stay the same; OpenSSL
 *     still needs a full chain to a built-in root, so this cannot make a bad site trusted).
 */
import tls from "tls";
import http from "http";
import https from "https";
import { X509Certificate } from "crypto";

const MAX_DEPTH = 3;
const MAX_CERT_BYTES = 64 * 1024;
const TIMEOUT_MS = 10_000;

export interface ChainFixResult {
  host: string;
  status: "already_trusted" | "fixed" | "failed";
  added: string[];
  reason?: string;
}

function peerCertificate(host: string, port: number, ca?: string[]): Promise<{ authorized: boolean; cert: X509Certificate | null; error?: string }> {
  return new Promise((resolve) => {
    const socket = tls.connect({ host, port, servername: host, rejectUnauthorized: false, ca, timeout: TIMEOUT_MS }, () => {
      const x = socket.getPeerX509Certificate?.() ?? null;
      resolve({ authorized: socket.authorized, cert: x, error: socket.authorizationError ? String(socket.authorizationError) : undefined });
      socket.end();
    });
    socket.on("error", (e) => resolve({ authorized: false, cert: null, error: e.message }));
    socket.on("timeout", () => { socket.destroy(); resolve({ authorized: false, cert: null, error: "timeout" }); });
  });
}

function caIssuersUrl(cert: X509Certificate): string | null {
  const m = /CA Issuers - URI:(\S+)/.exec(cert.infoAccess || "");
  return m ? m[1] : null;
}

function download(url: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const get = url.startsWith("https:") ? https.get : url.startsWith("http:") ? http.get : null;
    if (!get) return reject(new Error("unsupported AIA url"));
    const req = get(url, { timeout: TIMEOUT_MS }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`AIA download http ${res.statusCode}`)); }
      const chunks: Buffer[] = []; let size = 0;
      res.on("data", (c: Buffer) => { size += c.length; if (size > MAX_CERT_BYTES) req.destroy(new Error("AIA certificate too large")); else chunks.push(c); });
      res.on("end", () => resolve(Buffer.concat(chunks)));
    });
    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("AIA download timeout")));
  });
}

const inDate = (c: X509Certificate) => {
  const now = Date.now();
  return new Date(c.validFrom).getTime() <= now && now <= new Date(c.validTo).getTime();
};
const signedBy = (child: X509Certificate, issuer: X509Certificate) =>
  !!child.checkIssued(issuer) && child.verify(issuer.publicKey);

function installIntermediates(pems: string[]) {
  const t = tls as any;
  if (typeof t.setDefaultCACertificates === "function" && typeof t.getCACertificates === "function") {
    const current: string[] = t.getCACertificates("default");
    t.setDefaultCACertificates([...current, ...pems.filter((p) => !current.includes(p))]);
  } else {
    const current = (https.globalAgent.options.ca as string[] | undefined) ?? [...tls.rootCertificates];
    https.globalAgent.options.ca = [...current, ...pems.filter((p) => !current.includes(p))];
  }
}

/** `testRoots` is only for tests (extra trusted roots); production uses Node's built-in roots. */
export async function completeCertificateChain(host: string, opts: { port?: number; testRoots?: string[] } = {}): Promise<ChainFixResult> {
  const port = opts.port ?? 443;
  const rootPems = [...tls.rootCertificates, ...(opts.testRoots ?? [])];
  const first = await peerCertificate(host, port, opts.testRoots ? rootPems : undefined);
  if (first.authorized) return { host, status: "already_trusted", added: [] };
  if (!first.cert) return { host, status: "failed", added: [], reason: first.error || "no certificate" };

  const roots = rootPems.map((p) => new X509Certificate(p));
  const added: X509Certificate[] = [];
  let current = first.cert;
  for (let depth = 0; depth <= MAX_DEPTH; depth++) {
    if (roots.some((r) => signedBy(current, r))) {
      if (!added.length) return { host, status: "failed", added: [], reason: `${first.error} (chain is complete; not a missing-intermediate problem)` };
      const pems = added.map((c) => c.toString());
      installIntermediates(pems);
      const check = await peerCertificate(host, port, [...rootPems, ...pems]);
      return check.authorized
        ? { host, status: "fixed", added: added.map((c) => c.subject.replace(/\n/g, ", ")) }
        : { host, status: "failed", added: [], reason: `still not trusted after completing the chain: ${check.error}` };
    }
    if (depth === MAX_DEPTH) break;
    const url = caIssuersUrl(current);
    if (!url) return { host, status: "failed", added: [], reason: "certificate has no CA Issuers address" };
    let issuer: X509Certificate;
    try { issuer = new X509Certificate(await download(url)); }
    catch (e: any) { return { host, status: "failed", added: [], reason: `download ${url}: ${e.message}` }; }
    if (!signedBy(current, issuer)) return { host, status: "failed", added: [], reason: "downloaded issuer did not sign the certificate" };
    if (!issuer.ca || !inDate(issuer)) return { host, status: "failed", added: [], reason: "downloaded issuer is not a valid CA" };
    added.push(issuer);
    current = issuer;
  }
  return { host, status: "failed", added: [], reason: "no path to a trusted root" };
}
