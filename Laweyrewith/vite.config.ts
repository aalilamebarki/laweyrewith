import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  server: {
    host: "0.0.0.0",
    port: 5000,
    allowedHosts: true,
    hmr: {
      overlay: false,
    },
    watch: {
      ignored: [
        "**/node_modules/**",
        "**/.pythonlibs/**",
        "**/scripts/**",
        "**/scraper/**",
        "/tmp/**",
      ],
    },
    proxy: {
      "/api": {
        target: "http://localhost:3001",
        changeOrigin: true,
      },
      "/scraper": {
        target: "http://localhost:3001",
        changeOrigin: true,
      },
    },
  },
  plugins: [react()],
  resolve: {
    dedupe: ["react", "react-dom"],
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@shared": path.resolve(__dirname, "./shared"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          // React core ONLY — these packages never import from charts/ui,
          // so this chunk has no circular-dep risk.
          if (
            id.includes("/node_modules/react/") ||
            id.includes("/node_modules/react-dom/") ||
            id.includes("/node_modules/react-is/") ||
            id.includes("/node_modules/scheduler/") ||
            id.includes("/node_modules/react-router")
          ) {
            return "vendor";
          }

          // Heavy document-processing libraries (lazy-loaded only)
          if (
            id.includes("/node_modules/jspdf/") ||
            id.includes("/node_modules/jspdf-autotable/") ||
            id.includes("/node_modules/xlsx/") ||
            id.includes("/node_modules/docx/") ||
            id.includes("/node_modules/pdfjs-dist/") ||
            id.includes("/node_modules/qrcode/")
          ) {
            return "documents";
          }
        },
      },
    },
  },
});
