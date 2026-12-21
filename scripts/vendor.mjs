// Copies the PDF and DOCX libraries into public/vendor, so the page loads nothing from other websites.
import { cp, mkdir, rm } from "node:fs/promises";
const to = "public/vendor", pdf = "node_modules/pdfjs-dist";
await rm(to, { recursive: true, force: true });
await mkdir(to, { recursive: true });
for (const f of ["pdf.min.mjs", "pdf.renderer.min.mjs", "pdf.worker.min.mjs"]) await cp(`${pdf}/legacy/build/${f}`, `${to}/${f}`);
for (const d of ["cmaps", "standard_fonts"]) await cp(`${pdf}/${d}`, `${to}/${d}`, { recursive: true });
await cp("node_modules/jszip/dist/jszip.min.js", `${to}/jszip.min.js`);
await cp(`${pdf}/LICENSE`, `${to}/PDFJS-LICENSE.txt`);
await cp("node_modules/jszip/LICENSE.markdown", `${to}/JSZIP-LICENSE.txt`);
console.log("Libraries copied to", to);
