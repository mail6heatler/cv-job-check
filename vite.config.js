import { cp, mkdir } from "node:fs/promises";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Everything the page needs is served from our own site, so the security rules can forbid all others.
const pdfFiles = { name: "pdf-files", async closeBundle() {
  await mkdir("dist/vendor", { recursive: true });
  for (const d of ["cmaps", "standard_fonts"]) await cp(`node_modules/pdfjs-dist/${d}`, `dist/vendor/${d}`, { recursive: true });
  for (const [pkg, file] of [["pdfjs-dist", "LICENSE"], ["jszip", "LICENSE.markdown"], ["docx-preview", "LICENSE"], ["react", "LICENSE"], ["motion", "LICENSE.md"]]) await cp(`node_modules/${pkg}/${file}`, `dist/vendor/licenses/${pkg}.txt`).catch(() => console.warn("no license file for", pkg));
} };
export default defineConfig({ plugins: [react(), pdfFiles], build: { target: "es2022", assetsInlineLimit: 0, chunkSizeWarningLimit: 900 } });
