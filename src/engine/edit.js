// Changes to the real Word file: replace words inside their formatting, take out tables, text boxes, pictures and so on.
import { kids, kid, all, val, on, drop, under, make, writeXml } from "./word.js";
import { headingKind, sectionOf, isPhoto, CREATIVE } from "./checks.js";
import { readWord } from "./read.js";

// Runs one change on a fresh copy and returns the new WordFile.
export function change(word, run) {
  const cv = readWord(word); cv.gone = []; run(cv);
  return word.with([...[...cv.doms].filter(([p, d]) => d && /^word\/(?:document|header\d*|footer\d*|styles)\.xml$/.test(p)).map(([p, d]) => [p, writeXml(d)]), ...cv.gone.map(p => typeof p === "string" ? [p, null] : p)]).numbered();
}

/* ---------- text ---------- */

export function replaceRange(cv, l, start, end, text) {
  const hit = l.src.slice(start, end).filter(c => c.n), before = l.src.slice(0, start).findLast(c => c.n), after = l.src.slice(end).find(c => c.n);
  let node = hit[0]?.n || before?.n || after?.n, at;
  if (!node) return;
  at = hit[0] ? hit[0].i : before ? before.i + 1 : after.i;
  for (const n of new Set([node, ...hit.map(c => c.n)])) {
    const out = new Set(hit.filter(c => c.n === n).map(c => c.i)), raw = n.textContent, moved = i => i - [...out].filter(o => o < i).length;
    let s = [...Array(raw.length).keys()].filter(i => !out.has(i)).map(i => raw[i]).join("");
    const p = n === node ? moved(at) : 0;
    if (n === node) s = s.slice(0, p) + text + s.slice(p);
    n.textContent = s; n.setAttribute("xml:space", "preserve");
    for (const c of cv.letters.get(n) || []) if (!out.has(c.i) || !hit.includes(c)) { c.i = moved(c.i); if (n === node && c.i >= p) c.i += text.length; }
    if (n === node) at = p;
  }
  const fresh = [...text].flatMap(ch => ch.split("")).map((c, k) => ({ c, n: node, i: at + k }));
  cv.letters.get(node)?.push(...fresh);
  l.src = [...l.src.slice(0, start), ...fresh, ...l.src.slice(end)]; l.text = l.src.map(c => c.c).join("");
}
export function setLine(cv, l, text) { // changes only the words that differ, so bold and links stay where they were
  const a = l.text.match(/\s+|[^\s]+/g) || [], b = text.match(/\s+|[^\s]+/g) || [], n = a.length, m = b.length;
  const same = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1)); // longest run of words the two versions share
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) same[i][j] = a[i] === b[j] ? same[i + 1][j + 1] + 1 : Math.max(same[i + 1][j], same[i][j + 1]);
  const cuts = []; let i = 0, j = 0, at = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { at += a[i].length; i++; j++; continue; }
    const cut = { from: at, to: at, text: "" };
    while ((i < n || j < m) && !(i < n && j < m && a[i] === b[j])) { if (j >= m || (i < n && same[i + 1][j] >= same[i][j + 1])) { at += a[i].length; cut.to = at; i++; } else cut.text += b[j++]; }
    cuts.push(cut);
  }
  for (const c of cuts.reverse()) replaceRange(cv, l, c.from, c.to, c.text);
}
export function removeLine(cv, l) {
  const p = l.p, only = cv.lines.filter(x => x.p === p).length < 2, cell = under(p, "w:tc"), last = cell && all(cell, "w:p").length < 2;
  if (only && !last && !kid(kid(p, "w:pPr"), "w:sectPr")) drop(p); else replaceRange(cv, l, 0, l.src.length, "");
  cv.lines = cv.lines.filter(x => x !== l);
}
const cap = s => s.replace(/^(• )?(\p{L})/u, (m, b, c) => (b || "") + c.toUpperCase());
const neat = s => cap(s.replace(/ {2,}/g, m => (m.length === 2 ? "  " : " ")).replace(/^• +/, "• ").replace(/ +([,.;])/g, "$1").trim());
export function swap(cv, m, to) {
  const l = cv.lines[m.line]; replaceRange(cv, l, m.start, m.end, to);
  if (!to) setLine(cv, l, l.text.replace(/ {2,}/g, " ")); // a removed word leaves two spaces behind
  setLine(cv, l, neat(l.text));
}
// Takes a phrase out of a sentence together with its comma or "and": "a hard-working and honest person" becomes "an honest person".
export function cutPhrase(cv, m) {
  const l = cv.lines[m.line]; let { start, end } = m;
  const next = /^\s*(?:,\s*(?:and\s+)?|\s+and\s+)/.exec(l.text.slice(end)), prev = /(?:,\s*(?:and\s+)?|\s+and\s+)$/.exec(l.text.slice(0, start));
  if (next) end += next[0].length; else if (prev) start -= prev[0].length;
  swap(cv, { ...m, start, end }, "");
  setLine(cv, l, l.text.replace(/\b([Aa])n? (?=(\p{L}+))/gu, (t, a, w) => (/^(?:[aeio]|u(?!ni|se|s\b)|hon[eo]|hour|heir)/i.test(w) ? a + "n " : a + " ")));
}
export const swapAll = (cv, marks, to) => [...marks].sort((a, b) => b.line - a.line || b.start - a.start).forEach(m => swap(cv, m, to(m, cv.lines[m.line].text.slice(m.start, m.end))));
export const dropEmpty = (cv, marks) => [...new Set(marks.map(m => cv.lines[m.line]))].forEach(l => { if (!l.text.replace(/^• ?/, "").replace(/[\s:;,.|-]/g, "")) removeLine(cv, l); });

// Adds one skill the person says they have to the end of the Skills section. Returns false if there is no such section.
export function addSkill(cv, name) {
  let at = -1, end = cv.lines.length;
  cv.lines.forEach((l, i) => { if (l.bullet || l.part !== "body" && l.part !== "table") return; const k = sectionOf(l.text) && (l.bold || l.style === "heading" || l.text.length < 30); if (!k) return; if (sectionOf(l.text) === "skills" && at < 0) at = i; else if (at >= 0 && end === cv.lines.length) end = i; });
  if (at < 0) { const one = cv.lines.find(l => /^(?:technical |key |computer |other )?skills\s*:\s*\S/i.test(l.text)); if (!one) return false; setLine(cv, one, one.text.replace(/[.;,]?\s*$/, "") + ", " + name); return true; }
  const last = cv.lines[end - 1]; if (end - 1 === at) return false;
  const row = cv.lines.slice(at + 1, end).findLast(l => (l.text.match(/,/g) || []).length > 1) || (/,/.test(last.text) ? last : null);
  if (row) { setLine(cv, row, row.text.replace(/[.;,]?\s*$/, "") + ", " + name); return true; }
  const p = last.p.cloneNode(true); p.removeAttribute("cvid"); last.p.parentNode.insertBefore(p, last.p.nextSibling);
  const ts = all(p, "w:t"); ts.forEach((t, i) => { t.textContent = i ? "" : name; }); if (!ts.length) return false;
  for (const g of ["w:drawing", "w:pict", "w:br", "w:tab"]) all(p, g).filter(n => !under(n, "w:pPr")).forEach(drop);
  return true;
}

/* ---------- layout ---------- */

const textOf = n => all(n, "w:t").map(t => t.textContent).join("");
const light = hex => { const m = /^([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex || ""); return Boolean(m) && (parseInt(m[1], 16) * 299 + parseInt(m[2], 16) * 587 + parseInt(m[3], 16) * 114) / 1000 > 165; };
function darken(cv, p) { // white text from a dark sidebar would vanish on a white page
  const st = cv.styles.get(val(kid(kid(p, "w:pPr"), "w:pStyle")));
  for (const r of all(p, "w:r")) {
    let pr = kid(r, "w:rPr"); const own = kid(pr, "w:color");
    if (own ? light(val(own)) : light(cv.styles.color(st))) { if (!pr) { pr = make(p.ownerDocument, "w:rPr"); r.insertBefore(pr, r.firstChild); } drop(own); pr.appendChild(make(p.ownerDocument, "w:color", { "w:val": "222222" })); }
    drop(kid(pr, "w:shd"));
  }
  drop(kid(kid(p, "w:pPr"), "w:shd"));
}
const kindOf = cv => p => { const t = textOf(p).trim(); return headingKind(t) || (t && t.length < 45 && (CREATIVE.test(t) || cv.styles.get(val(kid(kid(p, "w:pPr"), "w:pStyle")))?.heading) ? "other" : null); };
const CONTACT = /@|\+?\d[\d\s()-]{8,}\d|linkedin|github|behance/i;

// Side-by-side text in a sensible order: name first, then contact details, then the main part, then the rest of the side part.
export function untangle(sides, kind, text = textOf) {
  const size = s => s.reduce((n, p) => n + text(p).length, 0), cut = s => { const i = s.findIndex(p => kind(p)); return i < 0 ? s.length : i; };
  const main = sides.reduce((a, b) => (size(b) > size(a) ? b : a)), side = sides.filter(s => s !== main).flat();
  if (!main.some(p => ["experience", "summary", "education", "projects"].includes(kind(p)))) return sides.flat();
  const blocks = []; for (const p of side) { if (!blocks.length || kind(p)) blocks.push([]); blocks.at(-1).push(p); }
  const contact = blocks.filter((b, i) => kind(b[0]) === "personal" ? b.some(p => CONTACT.test(text(p))) : i === 0 && !kind(b[0])), rest = blocks.filter(b => !contact.includes(b));
  return [...main.slice(0, cut(main)), ...contact.flat(), ...main.slice(cut(main)), ...rest.flat()];
}

function flattenTable(cv, tbl) {
  for (const inner of all(tbl, "w:tbl").filter(t => under(t, "w:tbl") === tbl)) flattenTable(cv, inner);
  const doc = tbl.ownerDocument, out = [], kind = kindOf(cv), rows = kids(tbl).filter(n => n.nodeName === "w:tr").map(tr => kids(tr).filter(n => n.nodeName === "w:tc").map(tc => kids(tc).filter(n => n.nodeName === "w:p" && (textOf(n).trim() || all(n, "w:drawing").length || all(n, "w:pict").length))));
  for (const cells of rows) {
    const full = cells.filter(c => c.length); if (!full.length) continue;
    if (full.length === 2 && full[0].length === 1 && kind(full[0][0])) { // "Experience" on the left, its text on the right
      const p = full[0][0]; for (const r of all(p, "w:r")) { let pr = kid(r, "w:rPr"); if (!pr) { pr = make(doc, "w:rPr"); r.insertBefore(pr, r.firstChild); } if (!kid(pr, "w:b")) pr.insertBefore(make(doc, "w:b"), pr.firstChild); }
      out.push(...full.flat());
    } else if (full.length > 1 && full.every(c => c.length === 1 && textOf(c[0]).trim().length < 120 && !all(c[0], "w:drawing").length)) { // a data row: one line, nothing lost
      const [first, ...more] = full.map(c => c[0]); let was = textOf(first).trim();
      for (const p of more) {
        const t = textOf(p).trim(), label = full.length === 2 && was.length < 34 && !/\d/.test(was) || /^:/.test(t) || /:$/.test(was);
        const r = make(doc, "w:r"), w = make(doc, "w:t"); w.setAttribute("xml:space", "preserve"); w.appendChild(doc.createTextNode(label ? (/^:|:$/.test(t.slice(0, 1)) || /:$/.test(was) ? " " : ": ") : ", ")); r.appendChild(w); first.appendChild(r);
        for (const n of kids(p)) if (n.nodeName !== "w:pPr") first.appendChild(n);
        was = t;
      }
      out.push(first);
    } else out.push(...(full.length > 1 ? untangle(full, kind) : full[0]));
  }
  for (const p of out) { darken(cv, p); tbl.parentNode.insertBefore(p, tbl); }
  drop(tbl);
}
const main = cv => cv.doms.get("word/document.xml"), body = cv => all(main(cv), "w:body")[0];
export function oneColumn(cv) {
  for (const box of all(main(cv), "w:txbxContent")) {
    if (under(box, "mc:Fallback")) continue;
    const host = under(box, "w:p"); if (!host) continue;
    let shape = box; for (let p = box.parentNode; p && p !== host; p = p.parentNode) if (["mc:AlternateContent", "w:drawing", "w:pict"].includes(p.nodeName)) shape = p;
    let after = host; for (const c of kids(box)) { host.parentNode.insertBefore(c, after.nextSibling); after = c; for (const p of c.nodeName === "w:p" ? [c] : all(c, "w:p")) darken(cv, p); }
    drop(shape);
  }
  for (const t of all(main(cv), "w:tbl").filter(t => !under(t, "w:tbl"))) flattenTable(cv, t);
  for (const c of all(main(cv), "w:cols")) c.removeAttribute("w:num");
  for (const b of all(main(cv), "w:br")) if (b.getAttribute("w:type") === "column") drop(b);
}
export function moveEdges(cv, footers = true) { // header and footer text goes into the page
  const b = body(cv), top = [], end = [];
  for (const [path, d] of cv.doms) {
    const kind = /^word\/(header|footer)\d*\.xml$/.exec(path)?.[1]; if (!d || !kind || (kind === "footer" && !footers)) continue;
    const root = d.documentElement;
    for (const t of all(root, "w:tbl").filter(t => !under(t, "w:tbl"))) flattenTable(cv, t);
    for (const p of kids(root).filter(n => n.nodeName === "w:p")) {
      if (textOf(p).trim() && !all(p, "w:instrText").length && !all(p, "w:fldSimple").length) {
        for (const h of all(p, "w:hyperlink")) { for (const c of kids(h)) h.parentNode.insertBefore(c, h); drop(h); } // its address list belongs to the header file
        for (const g of ["w:drawing", "w:pict"]) all(p, g).forEach(drop);
        const copy = main(cv).importNode(p, true); darken(cv, copy); (kind === "header" ? top : end).push(copy);
      }
      drop(p);
    }
    root.appendChild(make(d, "w:p"));
  }
  top.forEach(p => b.insertBefore(p, top.first = top.first || b.firstChild));
  const sect = kids(b).findLast(n => n.nodeName === "w:sectPr"); end.forEach(p => b.insertBefore(p, sect || null));
}
export function noPageNumbers(cv) {
  for (const [path, d] of cv.doms) if (d && /^word\/(?:header|footer|document)/.test(path)) for (const p of all(d, "w:p")) if ([...all(p, "w:instrText"), ...all(p, "w:fldSimple")].some(n => /^\s*(?:PAGE|NUMPAGES)\b/.test(n.textContent.trim() || n.getAttribute("w:instr") || "") || /\bPAGE\b/.test(n.getAttribute("w:instr") || ""))) kids(p).forEach(c => c.nodeName !== "w:pPr" && drop(c));
}
export function noPictures(cv, keepPhoto) {
  const photo = keepPhoto && cv.layout.pics.filter(isPhoto).sort((a, b) => b.w * b.h - a.w * a.h)[0]?.n;
  for (const d of cv.doms.values()) if (d) for (const name of ["w:drawing", "w:pict", "w:object"]) for (const n of all(d, name)) {
    if (n === photo || all(n, "w:txbxContent").length) continue;
    if (all(n, "a:blip").length || all(n, "v:imagedata").length || all(n, "c:chart").length || all(n, "dgm:relIds").length) { const p = under(n, "w:p"); drop(n); if (p && !textOf(p).trim() && !under(p, "w:tc") && !all(p, "w:drawing").length && !kid(kid(p, "w:pPr"), "w:sectPr")) drop(p); }
  }
}
export function noIcons(cv) {
  for (const d of cv.doms.values()) if (d) for (const n of [...all(d, "w:drawing"), ...all(d, "w:pict")]) { const e = all(n, "wp:extent")[0]; if (e && Number(e.getAttribute("cx")) <= 30 * 12700 && Number(e.getAttribute("cy")) <= 30 * 12700) drop(n); }
}
export function acceptChanges(cv) {
  for (const d of cv.doms.values()) if (d) {
    for (const n of ["w:del", "w:moveFrom", "w:commentRangeStart", "w:commentRangeEnd", "w:rPrChange", "w:pPrChange", "w:sectPrChange"]) all(d, n).forEach(drop);
    for (const n of [...all(d, "w:ins"), ...all(d, "w:moveTo")]) { for (const c of kids(n)) n.parentNode.insertBefore(c, n); drop(n); }
    for (const n of all(d, "w:commentReference")) drop(n.parentNode);
  }
  const files = [...cv.word.parts.keys()].filter(p => /^word\/(?:comments|people)\w*\.xml$/.test(p)); // the notes themselves leave the file, too
  const cut = (path, tag, attr) => { const s = cv.word.text(path); if (s) cv.gone.push([path, s.replace(new RegExp(`<${tag}\\b[^>]*?/>`, "g"), m => (files.some(f => m.includes(`${attr}="${attr === "PartName" ? "/" + f : f.slice(5)}"`)) ? "" : m))]); };
  cut("[Content_Types].xml", "Override", "PartName"); cut("word/_rels/document.xml.rels", "Relationship", "Target");
  cv.gone.push(...files);
}
export function noHidden(cv) {
  for (const l of cv.lines.filter(l => l.part === "body")) for (const r of all(l.p, "w:r")) { const pr = kid(r, "w:rPr"); if ((on(kid(pr, "w:vanish")) || /^f{6}$/i.test(val(kid(pr, "w:color")) || "")) && !kid(pr, "w:highlight") && !kid(pr, "w:shd") && !all(kid(l.p, "w:pPr"), "w:shd").length) drop(r); }
  for (const p of new Set(cv.lines.filter(l => l.part === "body").map(l => l.p))) if (p.parentNode && !textOf(p).trim() && !all(p, "w:drawing").length && !under(p, "w:tc") && !kid(kid(p, "w:pPr"), "w:sectPr")) drop(p);
}
export function setFont(cv, name) {
  for (const [path, d] of cv.doms) if (d && /^word\/(?:document|header|footer|styles)/.test(path)) for (const f of all(d, "w:rFonts")) {
    if (/symbol|wingdings/i.test(f.getAttribute("w:ascii") || "")) continue;
    for (const a of ["w:asciiTheme", "w:hAnsiTheme", "w:cstheme", "w:eastAsiaTheme"]) f.removeAttribute(a);
    for (const a of ["w:ascii", "w:hAnsi", "w:cs"]) f.setAttribute(a, name);
  }
  const st = cv.doms.get("word/styles.xml"), def = all(st, "w:rPrDefault")[0], pr = kid(def, "w:rPr");
  if (pr && !kid(pr, "w:rFonts")) pr.insertBefore(make(st, "w:rFonts", { "w:ascii": name, "w:hAnsi": name, "w:cs": name }), pr.firstChild);
}
export function minSize(cv, half) {
  for (const [path, d] of cv.doms) if (d && /^word\/(?:document|styles)/.test(path)) for (const n of [...all(d, "w:sz"), ...all(d, "w:szCs")]) if (Number(val(n)) < half) n.setAttribute("w:val", String(half));
}
