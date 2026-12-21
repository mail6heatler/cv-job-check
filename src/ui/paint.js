// Draws a CV on the desk and finds where each word sits on it.
import JSZip from "jszip";
import { parseAsync, renderDocument } from "docx-preview";
import worker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { all, under, WordFile } from "../engine/word.js";
import { readPdf, readWord } from "../engine/read.js";
import { CvError } from "../engine/errors.js";
import { isPhoto } from "../engine/checks.js";

export { JSZip };
export const WIDTH = 794; // one A4 page at normal size, in CSS pixels
const GAP = 26;
const OPTIONS = { inWrapper: false, ignoreLastRenderedPageBreak: true, renderChanges: true, renderComments: false, renderAltChunks: false, useBase64URL: true, ignoreFonts: true };

export async function openFile(file) {
  const name = file.name || "";
  if (file.size > 20e6) throw new CvError("This file is larger than 20 MB. Remove large pictures and try again.");
  const data = await file.arrayBuffer(), head = new Uint8Array(data.slice(0, 5)), isPdf = String.fromCharCode(...head) === "%PDF-" || /\.pdf$/i.test(name);
  if (/\.doc$/i.test(name)) throw new CvError("This is an old Word file (.doc). Open it in Word or Google Docs, save it as .docx or PDF, and try again.");
  if (!isPdf && !/\.docx$/i.test(name)) throw new CvError("Choose a PDF or a Word file (.docx).");
  if (isPdf) {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.min.mjs"); pdfjs.GlobalWorkerOptions.workerSrc = worker; // loaded only for people who bring a PDF
    return paintPdf(await readPdf(new Uint8Array(data), pdfjs, { cMapUrl: "/vendor/cmaps/", cMapPacked: true, standardFontDataUrl: "/vendor/standard_fonts/" }));
  }
  return paintWord(await WordFile.open(data, JSZip));
}

export async function paintWord(word) {
  const cv = readWord(word), screen = word.forScreen(), data = await screen.zip(JSZip, "uint8array");
  if (!cv.lines.length) throw new CvError("There is no text in this file. If your CV is a picture inside Word, type it out again.");
  const nodes = await renderDocument(await parseAsync(data, OPTIONS), OPTIONS);
  for (const n of nodes) if (n.nodeName === "STYLE") n.textContent = mend(n.textContent);
  return { cv, word, nodes, kind: "docx" };
}

async function paintPdf(cv) {
  const pages = [], ratio = Math.min(2.4, Math.max(1.6, devicePixelRatio * 1.2));
  for (let n = 1; n <= cv.pages; n++) {
    const page = await cv.doc.getPage(n), w = cv.layout.pageSizes[n - 1].w, view = page.getViewport({ scale: (WIDTH / w) * (n > 4 ? 1.2 : ratio) }), canvas = document.createElement("canvas");
    canvas.width = Math.ceil(view.width); canvas.height = Math.ceil(view.height);
    await page.render({ canvas, viewport: view }).promise;
    pages.push(canvas);
  }
  return { cv, nodes: pages, kind: "pdf" };
}

/* ---------- after the page is on screen ---------- */

// Two corrections to the styles that docx-preview writes: the default paragraph style must reach the text inside the paragraph,
// and a heading's linked character style must not replace the heading's own look.
function mend(css) {
  const seen = new Set();
  return css.replace(/\.docx p, (p\.[\w-]+) span(\s*\{)/g, '.docx p:not([class*="docx_"]) span, $1 span$2')
    .replace(/content:\s*"[^"]*[\uf000-\uf0ff][^"]*"/g, m => `content: "${/\uf0a7|\uf0a8|\uf06e/.test(m) ? "▪" : /\uf0fc/.test(m) ? "✓" : /\uf0d8/.test(m) ? "➢" : "•"}\\9"; font-family: Arial`) // bullets from the Symbol font, which phones don't have
    .replace(/(^|\n)(p\.[\w-]+ span) \{[^}]*\}/g, (rule, nl, sel) => { if (seen.has(sel)) return ""; seen.add(sel); return rule; });
}
const SHEET = `:host{display:block}section.docx{background:#fff;color:#111;hyphens:manual;box-sizing:border-box;margin:0 0 ${GAP}px;box-shadow:12px 14px 0 var(--shade);overflow:hidden}section.docx:last-of-type{margin-bottom:0}section.docx>article{position:relative}a{color:inherit;pointer-events:none}p{position:relative}canvas{display:block;width:100%;height:auto;background:#fff;box-shadow:12px 14px 0 var(--shade);margin:0 0 ${GAP}px}canvas:last-child{margin:0}ins{text-decoration:underline;color:#0a5cff}del{color:#c2245a}table{max-width:100%}`;
export function mount(host, nodes, kind) {
  const root = host.shadowRoot || host.attachShadow({ mode: "open" }), css = document.createElement("style"); css.textContent = SHEET;
  if (kind === "pdf") { root.replaceChildren(css, ...nodes); return root; }
  root.replaceChildren(...nodes.filter(n => n.nodeName === "STYLE"), css, ...nodes.filter(n => n.nodeName !== "STYLE"));
  for (const a of root.querySelectorAll("a")) a.removeAttribute("href");
  alignTabs(root);
  return root;
}
// Dates pushed to the right edge with a tab: the preview draws every tab as one space, so set the width here.
function alignTabs(root) {
  for (const p of root.querySelectorAll("p")) {
    if (p.dataset.tabs) continue; p.dataset.tabs = "1";
    const tabs = [...p.querySelectorAll("span")].filter(s => s.textContent === "\u2003" && !s.children.length); if (!tabs.length) continue;
    const last = tabs.at(-1), r = document.createRange(); r.setStartAfter(last); r.setEndAfter(p.lastChild);
    const k = p.getBoundingClientRect().width / (p.offsetWidth || 1) || 1, tail = r.toString().trim(), rest = r.getBoundingClientRect(), box = p.getBoundingClientRect();
    if (/\b(?:19|20)\d{2}\b|present/i.test(tail) && tail.length < 40 && rest.height / k < 40) { last.style.display = "inline-block"; const room = (box.right - rest.right) / k; if (room > 0) last.style.width = last.offsetWidth + room - 1 + "px"; }
    else for (const t of tabs) { t.style.display = "inline-block"; const at = t.offsetLeft, next = (Math.floor(at / 48) + 1) * 48; t.style.width = Math.max(8, next - at) + "px"; }
  }
}

// Answers "where is this text?" in page pixels, whatever the zoom.
export function locator(host, painted) {
  const { cv, kind } = painted, frame = () => { const o = host.getBoundingClientRect(); return { o, k: o.width / host.offsetWidth || 1 }; };
  const local = (r, { o, k }) => ({ x: (r.left - o.left) / k, y: (r.top - o.top) / k, w: r.width / k, h: r.height / k });
  if (kind === "pdf") {
    const tops = []; let y = 0; for (const s of cv.layout.pageSizes) { tops.push(y); y += (s.h * WIDTH) / s.w + GAP; }
    const f = p => WIDTH / cv.layout.pageSizes[p - 1].w;
    const rects = (l, a, b) => { const cs = l.src.slice(a, b).filter(c => c.a != null); if (!cs.length) return []; const x0 = Math.min(...cs.map(c => c.a)), x1 = Math.max(...cs.map(c => c.b)), s = f(l.page); return [{ x: x0 * s, y: tops[l.page - 1] + (l.y - l.size * 0.88) * s, w: (x1 - x0) * s, h: l.size * 1.18 * s }]; };
    return { rects, pictures: small => cv.layout.pics.filter(p => p.page).map(p => ({ x: p.x * f(p.page), y: tops[p.page - 1] + p.y * f(p.page), w: p.w * f(p.page), h: p.h * f(p.page), pt: p })), tables: () => [], lineAt: (px, py) => { const { o, k } = frame(), x = (px - o.left) / k, yy = (py - o.top) / k; return cv.lines.findIndex(l => rects(l, 0, l.src.length).some(r => x >= r.x - 4 && x <= r.x + r.w + 4 && yy >= r.y - 2 && yy <= r.y + r.h + 2)); }, element: () => null };
  }
  const root = host.shadowRoot, spots = new Map(), text = new Map();
  for (const s of root.querySelectorAll('span[id^="cvp"]')) { const id = s.id.slice(3); if (!spots.has(id)) spots.set(id, s.closest("p")); }
  const element = l => spots.get(l.p.getAttribute("cvid"));
  const nodesOf = l => { // pairs each piece of text in the file with the same piece on screen; both are in the same order
    if (text.has(l.p)) return text.get(l.p);
    const map = new Map(), el = element(l); text.set(l.p, map); if (!el) return map;
    const seen = []; for (const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); w.nextNode();) seen.push(w.currentNode);
    let j = 0; for (const t of all(l.p, "w:t")) { if (!t.textContent || under(t, "w:txbxContent") !== under(l.p, "w:txbxContent") || under(t, "mc:Fallback")) continue; const at = seen.findIndex((n, i) => i >= j && n.data === t.textContent); if (at >= 0) { map.set(t, seen[at]); j = at + 1; } }
    return map;
  };
  const rects = (l, a, b) => {
    const map = nodesOf(l), fr = frame(), out = []; let run = null;
    const close = () => { if (!run) return; const n = map.get(run.n); if (n && run.b <= n.data.length) { const r = document.createRange(); r.setStart(n, run.a); r.setEnd(n, run.b); for (const c of r.getClientRects()) if (c.width > 0.5) out.push(local(c, fr)); } run = null; };
    for (const c of l.src.slice(a, b)) { if (!c.n) continue; if (run && run.n === c.n && c.i >= run.b - 1) run.b = c.i + 1; else { close(); run = { n: c.n, a: c.i, b: c.i + 1 }; } }
    close();
    const rows = []; for (const r of out) { const same = rows.find(q => Math.abs(q.y + q.h / 2 - r.y - r.h / 2) < Math.max(5, r.h * 0.4) && r.x < q.x + q.w + 14 && r.x + r.w > q.x - 14); if (same) { const x = Math.min(same.x, r.x), y = Math.min(same.y, r.y); same.w = Math.max(same.x + same.w, r.x + r.w) - x; same.h = Math.max(same.y + same.h, r.y + r.h) - y; same.x = x; same.y = y; } else rows.push({ ...r }); }
    return rows;
  };
  return { rects, element, spots,
    pictures: () => { const fr = frame(); return [...root.querySelectorAll("img")].map(i => { const r = local(i.getBoundingClientRect(), fr); return { ...r, pt: { w: r.w * 0.75, h: r.h * 0.75 } }; }); },
    tables: () => { const fr = frame(); return [...root.querySelectorAll("table")].filter(t => !t.parentElement.closest("table")).map(t => local(t.getBoundingClientRect(), fr)); },
    lineAt: (px, py) => { const p = root.elementFromPoint(px, py)?.closest?.("p"); if (!p) return -1; const id = [...spots].find(([, e]) => e === p)?.[0], mine = cv.lines.map((l, i) => i).filter(i => cv.lines[i].p.getAttribute("cvid") === id); if (mine.length < 2) return mine[0] ?? -1; const { o, k } = frame(), y = (py - o.top) / k; return mine.find(i => rects(cv.lines[i], 0, cv.lines[i].src.length).some(r => y >= r.y - 3 && y <= r.y + r.h + 3)) ?? mine[0]; } };
}

// Boxes for every finding: { id, level, n, x, y, w, h, area? }
export function boxesFor(findings, where, cv, country) {
  const out = [];
  for (const f of findings) {
    if (f.id === "tables" || f.id === "textbox") { where.tables().forEach((r, n) => out.push({ ...r, id: f.id, level: f.level, n, area: true })); if (out.some(b => b.id === f.id)) continue; }
    if (f.id === "pictures" || f.id === "icons") {
      const pics = where.pictures(), photo = country === "BD" ? pics.filter(p => isPhoto(p.pt)).sort((a, b) => b.w * b.h - a.w * a.h)[0] : null;
      pics.filter(p => p !== photo && (p.pt.w <= 30.5 && p.pt.h <= 30.5) === (f.id === "icons")).forEach((r, n) => out.push({ ...r, id: f.id, level: f.level, n, area: true })); continue;
    }
    f.marks.forEach((m, n) => { const l = cv.lines[m.line]; if (l) for (const r of where.rects(l, m.start, m.end)) out.push({ ...r, id: f.id, level: f.level, n }); });
  }
  return out.sort((a, b) => b.w * b.h - a.w * a.h);
}
