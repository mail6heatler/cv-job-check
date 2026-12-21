// Reads a PDF or DOCX in the browser and returns its text in the order a simple ATS reader would get it,
// plus facts about the layout. Nothing here sends anything anywhere.
//
// Result: { kind, pages, lines: [{ text, part, page, bullet, size, bold, style, group }], layout: {...} }
//   part  is "body", "table", "header", "footer" or "textbox"
//   group is shared by lines that belong to one paragraph or bullet point

const BULLET = /^\s*[•●▪■◆◦‣∙·○►▶➤➢✓✔★*\-–—\uf0b7\uf0a7\uf0d8\uf0fc\uf076\uf0a8]\s+(?=\S)/;
const cleanText = s => s.replace(/[\u00a0\u2000-\u200a\u202f]/g, " ").replace(/\u00ad/g, "-").replace(/[\u200b\ufeff]/g, ""); // some PDFs store a normal hyphen as a "soft" one
const blankLayout = () => ({ tables: 0, columns: null, textboxes: 0, icons: 0, pictures: 0, charts: 0, scanned: [], hidden: [], tracked: 0, comments: 0,
  pageNumbers: false, iconFont: [], fonts: {}, sizes: {}, links: [] });
const add = (map, key, n) => { if (key) map[key] = (map[key] || 0) + n; };

export class CvError extends Error {}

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
    const biggest = pictures(ops, pdfjs.OPS, layout, W, H);
    const items = content.items.filter(i => i.str !== undefined);
    let line = null, chars = 0;
    const close = () => { if (line && line.text.trim()) lines.push(line); line = null; };
    for (const it of items) {
      const size = Math.hypot(it.transform[2], it.transform[3]) || it.height || 10, x = it.transform[4] - x0, y = H - (it.transform[5] - y0);
      const s = cleanText(it.str);
      if (line && s.trim() && (Math.abs(y - line.y) > Math.max(size, line.size) * 0.5 || x < line.end - size * 2)) close();
      if (s.trim()) {
        const font = fontName(page, it.fontName), bold = /bold|black|heavy|semibold|demi/i.test(font);
        if (!line) line = { text: "", part: "body", page: n, x, y, end: x, size, bold, segs: [], weight: {} };
        const gap = x - line.end;
        if (line.text && gap > size * 0.18 && !/\s$/.test(line.text) && !/^\s/.test(s)) line.text += " ";
        const seg = line.segs.at(-1);
        if (seg && gap < size * 1.6) { seg.text += (gap > size * 0.18 ? " " : "") + s; seg.end = x + it.width; } else line.segs.push({ text: s, x, end: x + it.width });
        const len = s.replace(/\s/g, "").length; chars += len;
        if (ICONS.test(font)) layout.iconFont.push({ line, start: line.text.length, end: line.text.length + s.length });
        line.text += s; line.end = x + it.width; line.bold = line.bold && bold;
        add(line.weight, size, len); line.size = Number(Object.entries(line.weight).sort((a, b) => b[1] - a[1])[0][0]); // the size most of the line uses
        add(layout.fonts, prettyFont(font), len); add(layout.sizes, Math.round(size * 2) / 2, len);
      } else if (line && s) line.text += " ";
      if (it.hasEOL) close();
    }
    close();
    if (chars < 60 && biggest > 0.4) layout.scanned.push(n);
    pageRows.push({ n, W, H, lines: lines.filter(l => l.page === n) });
    for (const a of await page.getAnnotations().catch(() => [])) if (a.url) layout.links.push({ url: a.url, text: textUnder(lines, a.rect, n, x0, y0, H) });
  }
  layout.columns = findColumns(pageRows);
  repeated(pageRows, layout);
  tidyLines(lines);
  groupPdf(lines);
  layout.iconFont = layout.iconFont.map(m => ({ ...m, line: lines.indexOf(m.line) })).filter(m => m.line >= 0);
  for (const l of lines) for (const k of ["segs", "weight", "startX", "bulletGroup", "end"]) delete l[k];
  return { kind: "pdf", pages: doc.numPages, lines, layout, doc };
}

const ICONS = /awesome|icon|material|fontello|academicons|entypo|glyph/i;
function fontName(page, id) { try { return page.commonObjs.has(id) ? page.commonObjs.get(id).name || "" : ""; } catch { return ""; } }
const prettyFont = f => /^(?:[A-Z]{6}\+)?(?:CM|SF|LM)[A-Za-z]{1,10}\d+/.test(f) ? "Computer Modern, the LaTeX font" : f.replace(/^[A-Z]{6}\+/, "").replace(/[-,](?:Bold|Italic|Oblique|Regular|Roman|Medium|Light|SemiBold|Black|MT|PSMT|BoldItalic|BoldMT|ItalicMT|BoldItalicMT|Identity|H).*$/i, "").replace(/(?:PSMT|PS|MT)$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").trim();

// Follows the drawing commands to learn how large each picture is on the page. Returns the largest share of the page.
function pictures(ops, OPS, layout, W, H) {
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
      if (w <= 30 && h <= 30) layout.icons++; else layout.pictures++;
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
  for (const { n, W, lines } of pages) {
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
      return { page: n, mixed: isMixed, jumps };
    }
  }
  return null;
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
  for (const l of lines) {
    l.text = l.text.replace(/\s+/g, " ").trim();
    l.bullet = BULLET.test(l.text + (/^\S$/.test(l.text) ? " x" : ""));
    if (l.bullet) l.text = "• " + l.text.replace(BULLET, "").replace(/^\S$/, "");
  }
  // A bullet sign alone on its line belongs to the text that follows it.
  for (let i = lines.length - 2; i >= 0; i--) if (lines[i].text === "• " || lines[i].text === "•") {
    const b = lines[i], nx = lines[i + 1];
    if (nx.page === b.page && Math.abs(nx.y - b.y) < nx.size && !nx.bullet) { nx.text = "• " + nx.text; nx.bullet = true; nx.x = Math.min(nx.x, b.x); }
    lines.splice(i, 1);
  }
}

/* ---------- DOCX ---------- */

const kids = n => Array.from(n.childNodes || []);
const kid = (n, name) => (n ? kids(n).find(c => c.nodeName === name) : undefined);
const all = (n, name) => (n ? Array.from(n.getElementsByTagName(name)) : []);
const val = n => n?.getAttribute?.("w:val");
const on = n => Boolean(n) && !/^(0|false|off|none)$/i.test(val(n) || "");

export async function readDocx(data, JSZip, Parser = globalThis.DOMParser) {
  let zip;
  try { zip = await JSZip.loadAsync(data); } catch { throw new CvError("This DOCX is damaged or isn't really a Word file. Open it in Word, save it again and try the new file."); }
  const text = f => zip.file(f)?.async("string");
  const xml = async f => { const s = await text(f); return s ? new Parser().parseFromString(s, "application/xml") : null; };
  const main = await xml("word/document.xml");
  if (!main) throw new CvError("This file doesn't have the parts of a Word document. Save it as .docx again and try the new file.");
  const layout = blankLayout(), lines = [], styles = readStyles(await xml("word/styles.xml"), await xml("word/theme/theme1.xml"));
  const rels = async f => Object.fromEntries(all(await xml(f), "Relationship").map(r => [r.getAttribute("Id"), r.getAttribute("Target")]));
  const links = await rels("word/_rels/document.xml.rels");
  let group = 0;

  function part(root, name, rel) {
    const boxes = [];
    const paragraph = (p, where) => {
      const pPr = kid(p, "w:pPr"), styleId = val(kid(pPr, "w:pStyle")), st = styles.get(styleId);
      let out = "", boldChars = 0, chars = 0, size = 0;
      const walk = (n, run, link) => {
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
            const before = out.length, url = rel[n.getAttribute("r:id")];
            kids(n).forEach(c => walk(c, run, true));
            if (url && !url.startsWith("#")) layout.links.push({ url, text: out.slice(before) });
            return;
          }
          case "w:txbxContent": boxes.push(n); return;
          case "w:drawing": case "w:pict": case "w:object": picture(n); break;
          case "w:tab": out += "\t"; return;
          case "w:br": case "w:cr": if (n.getAttribute("w:type") !== "page") out += "\n"; return;
          case "w:noBreakHyphen": out += "-"; return;
          case "w:sym": out += "\uf0b7"; return;
          case "w:r": run = kid(n, "w:rPr") || null; break;
          case "w:t": {
            const t = cleanText(n.textContent || ""), len = t.replace(/\s/g, "").length, f = styles.font(run, st), s = styles.size(run, st);
            if (len) {
              add(layout.fonts, f, len); add(layout.sizes, s, len); chars += len; size = Math.max(size, s);
              if (on(kid(run, "w:b")) || (st?.bold && !kid(run, "w:b"))) boldChars += len;
              if ((on(kid(run, "w:vanish")) || /^f{6}$/i.test(val(kid(run, "w:color")) || "")) && !kid(run, "w:highlight") && !kid(run, "w:shd") && !all(pPr, "w:shd").length && where === "body") layout.hidden.push(t.trim());
            }
            out += on(kid(run, "w:caps")) ? t.toUpperCase() : t;
            return;
          }
        }
        kids(n).forEach(c => walk(c, run, link));
      };
      kids(p).forEach(c => walk(c, null, false));
      const listed = Boolean(kid(pPr, "w:numPr")) || st?.list;
      group++;
      out.split("\n").forEach((t, k) => {
        t = t.replace(/[^\S\t]+/g, " ").replace(/ ?\t+ ?/g, "  ").trim();
        if (!t) return;
        const typed = BULLET.test(t), bullet = k === 0 && (listed || typed);
        lines.push({ text: bullet ? "• " + t.replace(BULLET, "") : t, part: where, page: 1, bullet, size, bold: chars > 0 && boldChars > chars * 0.9, style: st?.heading ? "heading" : "", group: out.includes("\n") ? ++group : group });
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
    if (w <= 30 && h <= 30) layout.icons++; else layout.pictures++;
  }

  const edges = async kind => {
    for (const f of Object.keys(zip.files).filter(f => new RegExp(`^word/${kind}\\d*\\.xml$`).test(f)).sort()) {
      const used = Object.entries(links).some(([id, t]) => t && f.endsWith("/" + t.split("/").pop()) && all(main, `w:${kind}Reference`).some(r => r.getAttribute("r:id") === id));
      const d = used && await xml(f);
      if (d) part(d.documentElement, kind, await rels(`word/_rels/${f.split("/").pop()}.rels`));
    }
  };
  await edges("header");
  const body = all(main, "w:body")[0];
  part(body, "body", links);
  await edges("footer");

  const cols = all(main, "w:cols").filter(c => Number(c.getAttribute("w:num")) > 1);
  if (cols.length) layout.columns = { page: 1, mixed: false, jumps: 0 };
  layout.tracked = all(main, "w:ins").length + all(main, "w:del").length;
  layout.comments = all(await xml("word/comments.xml"), "w:comment").length;
  const pages = Number(all(await xml("docProps/app.xml"), "Pages")[0]?.textContent) || 0;
  return { kind: "docx", pages, lines, layout };
}

function readStyles(doc, theme) {
  const by = new Map(), fontOf = f => f && (f.getAttribute("w:ascii") || (/^minor/.test(f.getAttribute("w:asciiTheme") || "") ? minor : /^major/.test(f.getAttribute("w:asciiTheme") || "") ? major : ""));
  const latin = n => all(all(theme, n)[0], "a:latin")[0]?.getAttribute("typeface") || "", minor = latin("a:minorFont"), major = latin("a:majorFont");
  const base = kid(kid(all(doc, "w:docDefaults")[0], "w:rPrDefault"), "w:rPr");
  const defaults = { font: fontOf(kid(base, "w:rFonts")) || "", size: Number(val(kid(base, "w:sz"))) / 2 || 10 };
  for (const s of all(doc, "w:style")) {
    const id = s.getAttribute("w:styleId"), name = val(kid(s, "w:name")) || "", rPr = kid(s, "w:rPr"), pPr = kid(s, "w:pPr");
    by.set(id, { id, base: val(kid(s, "w:basedOn")), isDefault: s.getAttribute("w:default") === "1" && s.getAttribute("w:type") === "paragraph", heading: /^(heading|title)\b/i.test(name) || Boolean(kid(pPr, "w:outlineLvl")),
      list: /^list\b/i.test(name) || Boolean(kid(pPr, "w:numPr")), bold: on(kid(rPr, "w:b")), font: fontOf(kid(rPr, "w:rFonts")), size: Number(val(kid(rPr, "w:sz"))) / 2 || 0 });
  }
  const normal = [...by.values()].find(s => s.isDefault);
  const up = (st, key) => { for (let s = st || normal, n = 0; s && n < 10; s = by.get(s.base), n++) if (s[key]) return s[key]; return normal?.[key] || defaults[key]; };
  return { get: id => by.get(id), font: (run, st) => fontOf(kid(run, "w:rFonts")) || up(st, "font"), size: (run, st) => Number(val(kid(run, "w:sz"))) / 2 || up(st, "size") };
}
