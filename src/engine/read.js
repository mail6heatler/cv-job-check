// Reads a PDF or DOCX in the browser and returns its text in the order a simple ATS reader would get it,
// plus facts about the layout. Nothing here sends anything anywhere.
//
// Result: { kind, pages, lines: [{ text, part, page, bullet, size, bold, style, group }], layout: {...} }
//   part  is "body", "table", "header", "footer" or "textbox"
//   group is shared by lines that belong to one paragraph or bullet point

import { CvError } from "./errors.js";
import { WordFile, kids, kid, all, val, on } from "./word.js";
export { CvError };

const BULLET = /^\s*[•●▪■◆◦‣∙·○►▶➤➢✓✔★*\-–—\uf0b7\uf0a7\uf0d8\uf0fc\uf076\uf0a8]\s+(?=\S)/;
// One letter as software sees it. Some PDFs store a normal hyphen as a "soft" one.
const letter = c => (/[\u00a0\u2000-\u200a\u202f]/.test(c) ? " " : c === "\u00ad" ? "-" : /[\u200b\ufeff]/.test(c) ? "" : c);
const cleanText = s => Array.from({ length: s.length }, (_, i) => letter(s[i])).join("");

// A line is a list of letters, and each letter remembers where it came from: a place in the Word file, or a spot on the PDF page.
// These helpers tidy the text without losing that.
const str = cs => cs.map(c => c.c).join("");
function squeeze(cs, tabs = "  ") {
  const out = [];
  for (let i = 0; i < cs.length; i++) {
    if (!/\s/.test(cs[i].c)) { out.push(cs[i]); continue; }
    let j = i, tab = false; while (j < cs.length && /\s/.test(cs[j].c)) tab = cs[j++].c === "\t" || tab;
    if (out.length && j < cs.length) { // the first space keeps its place in the file; "gap" remembers that there were more
      cs[i].c = " "; cs[i].gap = j - i; if (cs[j].a != null) cs[i].b = cs[j].a; out.push(cs[i]);
      if (tab && tabs.length > 1) out.push({ c: " " });
    }
    i = j - 1;
  }
  return out;
}
const DOT = [{ c: "•" }, { c: " " }];
function finish(l, cs, listed) {
  const m = BULLET.exec(str(cs) + (cs.length === 1 ? " x" : "")); l.bullet = Boolean(listed || m);
  l.src = l.bullet ? [...DOT, ...(m ? cs.slice(cs.length === 1 ? 1 : m[0].length) : cs)] : cs; l.text = str(l.src);
  return l;
}
const blankLayout = () => ({ pics: [], tables: 0, columns: null, textboxes: 0, icons: 0, pictures: 0, charts: 0, scanned: [], hidden: [], tracked: 0, comments: 0,
  pageNumbers: false, iconFont: [], fonts: {}, sizes: {}, links: [] });
const add = (map, key, n) => { if (key) map[key] = (map[key] || 0) + n; };

/* ---------- PDF ---------- */

export async function readPdf(data, pdfjs, options = {}) {
  let doc;
  try { doc = await pdfjs.getDocument({ data, fontExtraProperties: true, ...options }).promise; }
  catch (e) {
    if (e?.name === "PasswordException") throw new CvError("This PDF is locked with a password. An ATS can't open it either. Save a copy without the password and try again.");
    throw new CvError("This PDF is damaged or isn't really a PDF. Save it again and try the new file.");
  }
  if (doc.numPages > 15) throw new CvError(`This PDF has ${doc.numPages} pages. This check is for CVs of up to 15 pages.`);
  const layout = blankLayout(), lines = [], pageRows = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n), [x0, y0, x1, y1] = page.view, W = x1 - x0, H = y1 - y0;
    const ops = await page.getOperatorList(), content = await page.getTextContent();
    const biggest = pictures(ops, pdfjs.OPS, layout, W, H, [n, x0, y0]);
    const items = content.items.filter(i => i.str !== undefined); softHyphens(items, ops, pdfjs.OPS);
    let line = null, chars = 0;
    const close = () => { if (line && line.text.trim()) lines.push(line); line = null; };
    for (const it of items) {
      const size = Math.hypot(it.transform[2], it.transform[3]) || it.height || 10, x = it.transform[4] - x0, y = H - (it.transform[5] - y0);
      const s = cleanText(it.str);
      if (line && s.trim() && (Math.abs(y - line.y) > Math.max(size, line.size) * 0.5 || x < line.end - size * 2)) close();
      if (s.trim()) {
        const font = fontName(page, it.fontName), bold = /bold|black|heavy|semibold|demi/i.test(font);
        if (!line) line = { text: "", cs: [], part: "body", page: n, x, y, end: x, size, bold, segs: [], weight: {} };
        const gap = x - line.end;
        if (line.text && gap > size * 0.18 && !/\s$/.test(line.text) && !/^\s/.test(s)) { line.text += " "; line.cs.push({ c: " ", a: line.end, b: x }); }
        const seg = line.segs.at(-1);
        if (seg && gap < size * 1.6) { seg.text += (gap > size * 0.18 ? " " : "") + s; seg.end = x + it.width; } else line.segs.push({ text: s, x, end: x + it.width });
        const len = s.replace(/\s/g, "").length; chars += len;
        if (ICONS.test(font)) layout.iconFont.push({ line, start: line.text.length, end: line.text.length + s.length });
        line.text += s; line.cs.push(...spread(s, x, it.width).map(c => (ICONS.test(font) ? { ...c, icon: true } : c))); line.end = x + it.width; line.bold = line.bold && bold;
        add(line.weight, size, len); line.size = Number(Object.entries(line.weight).sort((a, b) => b[1] - a[1])[0][0]); // the size most of the line uses
        add(layout.fonts, prettyFont(font), len); add(layout.sizes, Math.round(size * 2) / 2, len);
      } else if (line && s) { line.text += " "; line.cs.push({ c: " ", a: line.end, b: line.end }); }
      if (it.hasEOL) close();
    }
    close();
    if (chars < 60 && biggest > 0.4) layout.scanned.push(n);
    pageRows.push({ n, W, H, lines: lines.filter(l => l.page === n) });
    for (const a of await page.getAnnotations().catch(() => [])) if (a.url) layout.links.push({ url: a.url, text: textUnder(lines, a.rect, n, x0, y0, H) });
  }
  layout.pageSizes = pageRows.map(p => ({ w: p.W, h: p.H }));
  layout.columns = findColumns(pageRows);
  repeated(pageRows, layout);
  tidyLines(lines);
  groupPdf(lines);
  layout.iconFont = layout.iconFont.map(m => ({ ...m, line: lines.indexOf(m.line) })).filter(m => m.line >= 0);
  for (const l of lines) for (const k of ["segs", "weight", "startX", "bulletGroup", "cs"]) delete l[k];
  return { kind: "pdf", pages: doc.numPages, lines, layout, doc };
}

// The PDF library leaves out "soft" hyphens, but some CV templates print every hyphen as one, so "2023 - 2024" would lose its dash.
// The drawing commands still have them. Both lists are in the same order, so walk them together and put the hyphens back.
function softHyphens(items, ops, OPS) {
  const drawn = Array.from(ops.fnArray.map((f, k) => (f === OPS.showText ? ops.argsArray[k][0].filter(g => g?.unicode).map(g => g.unicode).join("").normalize("NFKC") : "")).join(""));
  if (!drawn.includes("\u00ad")) return;
  let d = 0, last = null, space = false;
  for (const it of items) {
    let s = "";
    if (!it.str.trim()) { space = space || Boolean(it.str) && !it.hasEOL; continue; }
    for (const c of it.str) {
      if (/\s/.test(c)) { s += c; continue; }
      while (d < drawn.length && (/\s/.test(drawn[d]) || (drawn[d] === "\u00ad" && c !== "\u00ad"))) if (drawn[d++] === "\u00ad") { if (s.trim()) s += /\s$/.test(s) ? "- " : "-"; else if (last && !space) last.str += "-"; else s += "- "; } // the end of the line before, or a dash between two dates
      if (drawn[d] !== c) { const at = drawn.indexOf(c, d); if (at < 0 || at - d > 6) return; d = at; } // the lists don't match: change nothing more
      s += c; d++;
    }
    it.str = s; last = it; space = /\s$/.test(s);
  }
}

// Where each letter of a printed piece sits, from rough letter widths. Good enough to draw a box around a word.
const wide = c => (/[mwMW@%]/.test(c) ? 1.55 : /[A-Z]/.test(c) ? 1.25 : /[iljtf.,:;'|!()\[\]]/.test(c) ? 0.52 : c === " " ? 0.55 : 1);
function spread(s, x, width) {
  const w = Array.from({ length: s.length }, (_, i) => wide(s[i])), sum = w.reduce((a, b) => a + b, 0) || 1; let at = x;
  return w.map((v, i) => { const a = at; at += (v / sum) * width; return { c: s[i], a, b: at }; });
}

const ICONS = /awesome|icon|material|fontello|academicons|entypo|glyph/i;
function fontName(page, id) { try { return page.commonObjs.has(id) ? page.commonObjs.get(id).name || "" : ""; } catch { return ""; } }
const prettyFont = f => /^(?:[A-Z]{6}\+)?(?:CM|SF|LM)[A-Za-z]{1,10}\d+/.test(f) ? "Computer Modern, the LaTeX font" : f.replace(/^[A-Z]{6}\+/, "").replace(/[-,](?:Bold|Italic|Oblique|Regular|Roman|Medium|Light|SemiBold|Black|MT|PSMT|BoldItalic|BoldMT|ItalicMT|BoldItalicMT|Identity|H).*$/i, "").replace(/(?:PSMT|PS|MT)$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").trim();

// Follows the drawing commands to learn how large each picture is on the page. Returns the largest share of the page.
function pictures(ops, OPS, layout, W, H, [page, x0, y0]) {
  let m = [1, 0, 0, 1, 0, 0], biggest = 0; const stack = [];
  const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const kinds = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject]);
  ops.fnArray.forEach((fn, i) => {
    const a = ops.argsArray[i];
    if (fn === OPS.save) stack.push(m); else if (fn === OPS.restore) m = stack.pop() || m;
    else if (fn === OPS.transform) m = mul(m, a);
    else if (fn === OPS.paintFormXObjectBegin) { stack.push(m); if (a?.[0]) m = mul(m, a[0]); } else if (fn === OPS.paintFormXObjectEnd) m = stack.pop() || m;
    else if (kinds.has(fn)) {
      const w = Math.hypot(m[0], m[1]), h = Math.hypot(m[2], m[3]), share = (w * h) / (W * H);
      biggest = Math.max(biggest, share);
      if (share > 0.4 || w < 3 || h < 3) return; // a full-page scan or background, or a thin line
      if (w <= 30 && h <= 30) layout.icons++; else { layout.pictures++; layout.pics.push({ w, h, page, x: Math.min(m[4], m[4] + m[0] + m[2]) - x0, y: H - (Math.max(m[5], m[5] + m[1] + m[3]) - y0) }); }
    }
  });
  return biggest;
}

function textUnder(lines, rect, page, x0, y0, H) {
  const [ax, ay, bx, by] = [Math.min(rect[0], rect[2]) - x0, H - (Math.max(rect[1], rect[3]) - y0), Math.max(rect[0], rect[2]) - x0, H - (Math.min(rect[1], rect[3]) - y0)];
  const l = lines.find(l => l.page === page && l.y >= ay - 2 && l.y <= by + 2 && l.x < bx && l.end > ax);
  if (!l) return "";
  const w = (l.end - l.x) / Math.max(1, l.text.length); // good enough: assumes even letter widths
  return l.text.slice(Math.max(0, Math.floor((ax - l.x) / w)), Math.ceil((bx - l.x) / w)).trim();
}

const DATEISH = /\b(?:19|20)\d{2}\b|\bpresent\b|\bcurrent\b/i;

// Side-by-side text: many separate pieces that start at the same place, with other text to their left and almost nothing crossing over.
// Right-aligned dates don't count, because they start at different places and are short.
function findColumns(pages) {
  const found = [];
  page: for (const { n, W, lines } of pages) {
    const segs = lines.flatMap((l, i) => l.segs.map(s => ({ ...s, y: l.y, i })));
    if (segs.length < 12) continue;
    const left = Math.min(...segs.map(s => s.x));
    const starts = segs.filter(s => s.x > left + W * 0.16 && s.x < W * 0.8).sort((a, b) => a.x - b.x);
    for (let a = 0; a < starts.length; a++) {
      const right = starts.filter(s => Math.abs(s.x - starts[a].x) <= 3);
      if (right.length < 7) continue;
      const wordy = right.filter(s => s.text.trim().length >= 9 && !(DATEISH.test(s.text) && s.text.length < 32));
      if (wordy.length < right.length * 0.5) continue;
      const x = Math.min(...right.map(s => s.x)), top = Math.min(...right.map(s => s.y)) - 2, bottom = Math.max(...right.map(s => s.y)) + 2;
      const near = segs.filter(s => s.y >= top && s.y <= bottom), beside = near.filter(s => s.end < x - 6), crossing = near.filter(s => s.x < x - 6 && s.end > x + 6);
      if (new Set(beside.map(s => Math.round(s.y / 4))).size < 6 || crossing.length > near.length * 0.12) continue;
      // "Jan 2020    Company" or "Tools:    Python" reads correctly straight across, so that isn't two columns.
      const mid = beside.map(s => s.text.trim().length).sort((p, q) => p - q)[beside.length >> 1], paired = beside.filter(s => near.some(r => r.i === s.i && r.x >= x - 4));
      if (mid <= 24 && paired.length >= beside.length * 0.75) continue;
      // Does the file store the text jumping between the two sides?
      const order = near.filter(s => s.end < x - 6 || s.x >= x - 4).sort((p, q) => p.i - q.i || p.x - q.x).map(s => (s.x >= x - 4 ? "R" : "L"));
      let jumps = 0; order.forEach((o, k) => { if (k && o !== order[k - 1]) jumps++; });
      const mixed = near.find(s => s.end < x - 6 && near.some(r => r.i === s.i && r.x >= x - 4));
      const isMixed = jumps > 6 || (jumps > 3 && Boolean(mixed));
      if (isMixed) for (const l of lines) l.wide = l.y >= top && l.y <= bottom && l.segs.some(s => s.end < x - 6) && l.segs.some(s => s.x >= x - 4);
      found.push({ page: n, mixed: isMixed, jumps, x, top, bottom });
      continue page;
    }
  }
  return found.length ? { ...found[0], mixed: found.some(f => f.mixed), cuts: found } : null;
}

// The same line at the top or bottom of every page, or a lone page number.
function repeated(pages, layout) {
  if (pages.length < 2) return;
  const rows = pages.map(p => [...p.lines].sort((a, b) => a.y - b.y)), shape = l => l.text.replace(/\d+/g, "#").replace(/\s+/g, " ").trim();
  const lone = l => /^\W*(?:page\s*)?\d{1,2}(?:\s*(?:of|\/)\s*\d{1,2})?\W*$/i.test(l.text);
  for (const [at, name, from] of [[-1, "footer", 0], [0, "header", 1]]) { // the first page has its own top, so running headers are compared from page 2
    const edge = rows.slice(from).map(r => r.at(at)).filter(Boolean);
    if (edge.length < 2 || !(edge.every(lone) || edge.every(l => shape(l) === shape(edge[0]) && l.text.length > 2))) continue;
    if (edge.every(l => /\d/.test(l.text)) && new Set(edge.map(l => l.text)).size > 1) layout.pageNumbers = true;
    edge.forEach(l => { l.part = name; });
  }
}

// A bullet point or paragraph often runs over several printed lines, so give those lines one group.
function groupPdf(lines) {
  let g = 0;
  lines.forEach((l, i) => {
    const p = lines[i - 1];
    const joins = p && !l.bullet && p.page === l.page && l.part === p.part && Math.abs(l.size - p.size) < l.size * 0.07 && l.bold === p.bold
      && l.y - p.y > 0 && l.y - p.y < p.size * 1.75 && !/[:]$/.test(p.text) && p.text.length > 45
      && (p.bulletGroup ? l.x > p.startX + 2 : Math.abs(l.x - p.x) < 3);
    l.group = joins ? p.group : ++g;
    l.bulletGroup = joins ? p.bulletGroup : l.bullet;
    l.startX = joins ? p.startX : l.x;
  });
}

function tidyLines(lines) {
  for (const l of lines) finish(l, squeeze(l.cs, " "));
  // A bullet sign alone on its line belongs to the text that follows it.
  for (let i = lines.length - 2; i >= 0; i--) if (lines[i].text === "• " || lines[i].text === "•") {
    const b = lines[i], nx = lines[i + 1];
    if (nx.page === b.page && Math.abs(nx.y - b.y) < nx.size && !nx.bullet) { nx.src = [...DOT, ...nx.src]; nx.text = str(nx.src); nx.bullet = true; nx.x = Math.min(nx.x, b.x); }
    lines.splice(i, 1);
  }
}

// A person's reading order for a PDF: two columns are pulled apart instead of being read straight across.
export function humanOrder(cv, untangle) {
  const cuts = cv.layout.columns?.cuts || [], out = [];
  const half = (l, cs) => { const bare = l.bullet && cs[0] === l.src[0] ? cs.slice(2) : cs, t = squeeze(bare.map(c => ({ ...c })), " "); return t.length ? finish({ ...l, x: t.find(c => c.a != null)?.a ?? l.x }, t, bare !== cs) : null; };
  for (let n = 1; n <= cv.pages; n++) {
    const page = cv.lines.filter(l => l.page === n && l.part === "body"), cut = cuts.find(c => c.page === n);
    if (!cut) { out.push(...page); continue; }
    const inside = l => l.y >= cut.top - 1 && l.y <= cut.bottom + 1, full = Math.min(Infinity, ...page.filter(l => l.y > cut.bottom + 1 && l.x < cut.x - 6 && l.end > cut.x + 6).map(l => l.y)); // where one wide column starts again
    const left = [], right = [], above = [], below = [];
    for (const l of page) {
      if (!inside(l) && (l.y < cut.top || l.y >= full || l.end >= cut.x)) { (l.y < cut.top ? above : below).push(l); continue; }
      const cs = l.src, a = half(l, cs.filter(c => c.a == null ? l.x < cut.x - 6 : c.a < cut.x - 4)), b = half(l, cs.filter(c => (c.a == null ? l.x >= cut.x - 6 : c.a >= cut.x - 4)));
      if (a) left.push(a); if (b) right.push(b);
    }
    for (const s of [left, right]) { s.sort((p, q) => p.y - q.y || p.x - q.x); groupPdf(s); }
    const g = l => l.group; left.forEach(l => { l.group = "L" + n + g(l); }); right.forEach(l => { l.group = "R" + n + g(l); });
    above.sort((p, q) => p.y - q.y); out.push(...above, ...untangle([left, right].filter(s => s.length)), ...below.sort((p, q) => p.y - q.y));
  }
  return out;
}

/* ---------- DOCX ---------- */

// Reads an open WordFile. Lines point into the parsed file (l.p is the paragraph, l.src the letters), so a fix can change the real document.
export function readWord(word) {
  const doms = new Map(), xml = path => { if (!doms.has(path)) doms.set(path, word.xml(path)); return doms.get(path); };
  const main = xml("word/document.xml"), layout = blankLayout(), lines = [], letters = new Map();
  const styles = readStyles(xml("word/styles.xml"), xml("word/theme/theme1.xml"));
  const rels = f => Object.fromEntries(all(xml(f), "Relationship").map(r => [r.getAttribute("Id"), r.getAttribute("Target")]));
  const links = rels("word/_rels/document.xml.rels");
  let group = 0;

  function part(root, name, rel, path) {
    const boxes = [];
    const paragraph = (p, where) => {
      const pPr = kid(p, "w:pPr"), styleId = val(kid(pPr, "w:pStyle")), st = styles.get(styleId);
      const cs = []; let boldChars = 0, chars = 0, size = 0;
      const put = (c, n, i) => { const e = n ? { c, n, i } : { c }; cs.push(e); if (n) (letters.get(n) || letters.set(n, []).get(n)).push(e); };
      const walk = (n, run) => {
        switch (n.nodeName) {
          case "w:pPr": case "w:rPr": case "w:del": case "w:delText": case "mc:Fallback": case "w:moveFrom": return;
          case "w:instrText": {
            const t = n.textContent || "", h = /HYPERLINK\s+"([^"]+)"/.exec(t);
            if (/^\s*(PAGE|NUMPAGES)\b/.test(t)) layout.pageNumbers = true;
            if (h) layout.links.push({ url: h[1], text: "" });
            return;
          }
          case "w:fldSimple": if (/^\s*(PAGE|NUMPAGES)\b/.test(n.getAttribute("w:instr") || "")) { layout.pageNumbers = true; return; } break;
          case "w:hyperlink": {
            const before = cs.length, url = rel[n.getAttribute("r:id")];
            kids(n).forEach(c => walk(c, run));
            if (url && !url.startsWith("#")) layout.links.push({ url, text: str(cs.slice(before)) });
            return;
          }
          case "w:txbxContent": boxes.push(n); return;
          case "w:drawing": case "w:pict": case "w:object": picture(n); break;
          case "w:tab": put("\t"); return;
          case "w:br": case "w:cr": if (n.getAttribute("w:type") !== "page") put("\n"); return;
          case "w:noBreakHyphen": put("-"); return;
          case "w:sym": put("\uf0b7"); return;
          case "w:r": run = kid(n, "w:rPr") || null; break;
          case "w:t": {
            const raw = n.textContent || "", caps = on(kid(run, "w:caps")), len = cleanText(raw).replace(/\s/g, "").length;
            if (len) {
              const f = styles.font(run, st), s = styles.size(run, st);
              add(layout.fonts, f, len); add(layout.sizes, s, len); chars += len; size = Math.max(size, s);
              if (on(kid(run, "w:b")) || (st?.bold && !kid(run, "w:b"))) boldChars += len;
              if ((on(kid(run, "w:vanish")) || /^f{6}$/i.test(val(kid(run, "w:color")) || "")) && !kid(run, "w:highlight") && !kid(run, "w:shd") && !all(pPr, "w:shd").length && where === "body") layout.hidden.push(cleanText(raw).trim());
            }
            for (let i = 0; i < raw.length; i++) { const c = letter(raw[i]), up = c.toUpperCase(); if (c) put(caps && up.length === 1 ? up : c, n, i); }
            return;
          }
        }
        kids(n).forEach(c => walk(c, run));
      };
      kids(p).forEach(c => walk(c, null));
      const listed = Boolean(kid(pPr, "w:numPr")) || st?.list, rows = [[]];
      for (const c of cs) if (c.c === "\n") rows.push([]); else rows.at(-1).push(c);
      group++;
      rows.forEach((row, k) => {
        const t = squeeze(row); if (!t.length) return;
        lines.push(finish({ id: `${p.getAttribute("cvid")}.${k}`, p, path, part: where, page: 1, size, bold: chars > 0 && boldChars > chars * 0.9, style: st?.heading ? "heading" : "", group: rows.length > 1 ? ++group : group }, t, k === 0 && listed));
      });
    };
    const block = (n, where) => {
      if (n.nodeName === "w:p") paragraph(n, where);
      else if (n.nodeName === "w:tbl") { if ((n.textContent || "").trim()) layout.tables++; kids(n).forEach(c => block(c, where === "body" ? "table" : where)); }
      else if (n.nodeName !== "w:del" && n.nodeName !== "mc:Fallback") kids(n).forEach(c => block(c, where));
    };
    kids(root).forEach(n => block(n, name));
    while (boxes.length) { const b = boxes.shift(); if ((b.textContent || "").trim()) { layout.textboxes++; kids(b).forEach(n => block(n, name === "body" ? "textbox" : name)); } }
  }
  function picture(n) {
    if (all(n, "c:chart").length || all(n, "dgm:relIds").length) { layout.charts++; return; }
    if (!all(n, "a:blip").length && !all(n, "v:imagedata").length) return;
    const e = all(n, "wp:extent")[0], w = Number(e?.getAttribute("cx") || 1e6) / 12700, h = Number(e?.getAttribute("cy") || 1e6) / 12700;
    if (w <= 30 && h <= 30) layout.icons++; else { layout.pictures++; layout.pics.push({ w, h, n }); }
  }

  const edges = kind => {
    for (const f of [...word.parts.keys()].filter(f => new RegExp(`^word/${kind}\\d*\\.xml$`).test(f)).sort()) {
      const used = Object.entries(links).some(([id, t]) => t && f.endsWith("/" + t.split("/").pop()) && all(main, `w:${kind}Reference`).some(r => r.getAttribute("r:id") === id));
      const d = used && xml(f);
      if (d) part(d.documentElement, kind, rels(`word/_rels/${f.split("/").pop()}.rels`), f);
    }
  };
  edges("header");
  part(all(main, "w:body")[0], "body", links, "word/document.xml");
  edges("footer");

  const cols = all(main, "w:cols").filter(c => Number(c.getAttribute("w:num")) > 1);
  if (cols.length) layout.columns = { page: 1, mixed: false, jumps: 0 };
  layout.tracked = all(main, "w:ins").length + all(main, "w:del").length;
  layout.comments = all(xml("word/comments.xml"), "w:comment").length;
  const pages = Number(all(xml("docProps/app.xml"), "Pages")[0]?.textContent) || 0;
  return { kind: "docx", pages, lines, layout, word, doms, letters, styles };
}

export const readDocx = async (data, JSZip) => readWord(await WordFile.open(data, JSZip));

function readStyles(doc, theme) {
  const by = new Map(), fontOf = f => f && (f.getAttribute("w:ascii") || (/^minor/.test(f.getAttribute("w:asciiTheme") || "") ? minor : /^major/.test(f.getAttribute("w:asciiTheme") || "") ? major : ""));
  const latin = n => all(all(theme, n)[0], "a:latin")[0]?.getAttribute("typeface") || "", minor = latin("a:minorFont"), major = latin("a:majorFont");
  const base = kid(kid(all(doc, "w:docDefaults")[0], "w:rPrDefault"), "w:rPr");
  const defaults = { font: fontOf(kid(base, "w:rFonts")) || "", size: Number(val(kid(base, "w:sz"))) / 2 || 10 };
  for (const s of all(doc, "w:style")) {
    const id = s.getAttribute("w:styleId"), name = val(kid(s, "w:name")) || "", rPr = kid(s, "w:rPr"), pPr = kid(s, "w:pPr");
    by.set(id, { id, base: val(kid(s, "w:basedOn")), isDefault: s.getAttribute("w:default") === "1" && s.getAttribute("w:type") === "paragraph", heading: /^(heading|title)\b/i.test(name) || Boolean(kid(pPr, "w:outlineLvl")),
      list: /^list\b/i.test(name) || Boolean(kid(pPr, "w:numPr")), bold: on(kid(rPr, "w:b")), color: val(kid(rPr, "w:color")) || "", font: fontOf(kid(rPr, "w:rFonts")), size: Number(val(kid(rPr, "w:sz"))) / 2 || 0 });
  }
  const normal = [...by.values()].find(s => s.isDefault);
  const up = (st, key) => { for (let s = st || normal, n = 0; s && n < 10; s = by.get(s.base), n++) if (s[key]) return s[key]; return normal?.[key] || defaults[key]; };
  return { get: id => by.get(id), color: st => { for (let s = st || normal, n = 0; s && n < 10; s = by.get(s.base), n++) if (s.color) return s.color; return ""; }, font: (run, st) => fontOf(kid(run, "w:rFonts")) || up(st, "font"), size: (run, st) => Number(val(kid(run, "w:sz"))) / 2 || up(st, "size") };
}
