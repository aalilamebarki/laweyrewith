import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { ErrorBoundary } from "@/components/ErrorBoundary";

function esc(s: string): string {
  const d = document.createElement("div");
  d.textContent = s;
  return d.innerHTML;
}

window.addEventListener("error", (e) => {
  const root = document.getElementById("root");
  if (root && !root.children.length) {
    root.innerHTML = `<div style="padding:2rem;font-family:monospace;direction:ltr;background:#fff;color:#c00;min-height:100vh">
      <h2>JS Error (pre-React)</h2>
      <pre style="white-space:pre-wrap;word-break:break-all">${esc(e.message)}\n\n${esc(e.filename || "")}:${e.lineno}\n\n${esc(e.error?.stack || "")}</pre>
    </div>`;
  }
});

window.addEventListener("unhandledrejection", (e) => {
  const root = document.getElementById("root");
  if (root && !root.children.length) {
    root.innerHTML = `<div style="padding:2rem;font-family:monospace;direction:ltr;background:#fff;color:#c00;min-height:100vh">
      <h2>Unhandled Promise Rejection</h2>
      <pre style="white-space:pre-wrap;word-break:break-all">${esc(String(e.reason))}</pre>
    </div>`;
  }
});

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
