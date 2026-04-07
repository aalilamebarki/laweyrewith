const http = require("http");
const { exec } = require("child_process");
const crypto = require("crypto");

const PORT = 9000;
const SECRET = process.env.WEBHOOK_SECRET || "change-this-secret";
const PROJECT_PATH = "/home/aaliilambarki/htdocs/laweyrewith.growhubtips.com";
const APP_DIR = PROJECT_PATH + "/buddy-mail-magic-a52e763e-1";

function runDeploy(res) {
  console.log("[DEPLOY] Starting deployment...");

  const script = `
    export NVM_DIR=~/.nvm
    source ~/.nvm/nvm.sh
    cd ${PROJECT_PATH} && git pull origin main
    cd ${APP_DIR} && npm install --legacy-peer-deps
    npx vite build
    pm2 restart lawyerewith --update-env
  `;

  exec(`bash -c '${script.replace(/'/g, "'\\''")}'`, { timeout: 300000 }, (err, stdout, stderr) => {
    if (err) {
      console.error("[DEPLOY] Error:", err.message);
      console.error(stderr);
      res.writeHead(500);
      res.end("Deployment failed: " + err.message);
    } else {
      console.log("[DEPLOY] Deployment successful!");
      console.log(stdout);
      res.writeHead(200);
      res.end("Deployed successfully");
    }
  });
}

const server = http.createServer((req, res) => {
  if (req.method === "POST" && req.url === "/deploy") {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      const signature = req.headers["x-hub-signature-256"];
      if (signature) {
        const hmac = crypto.createHmac("sha256", SECRET);
        hmac.update(body);
        const expected = "sha256=" + hmac.digest("hex");
        if (signature !== expected) {
          res.writeHead(403);
          res.end("Invalid signature");
          return;
        }
      }
      runDeploy(res);
    });
  } else if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200);
    res.end("OK");
  } else {
    res.writeHead(404);
    res.end("Not found");
  }
});

server.listen(PORT, () => {
  console.log(`[DEPLOY] Webhook server listening on port ${PORT}`);
  console.log(`[DEPLOY] Endpoint: POST http://141.147.32.195:${PORT}/deploy`);
});
