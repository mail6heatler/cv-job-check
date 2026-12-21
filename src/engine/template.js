// Turns any CV, Word or PDF, into a clean one-column Word file. Every word of the original is kept.
import { headingKind, headFor, contact, CREATIVE, SPACED } from "./checks.js";
import { humanOrder, readWord } from "./read.js";
import { change, untangle, oneColumn, moveEdges, noHidden } from "./edit.js";
import { unspace } from "./fix.js";
import { WordFile } from "./word.js";

const MW = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?", ONE = `(?:(?:${MW}|\\d{1,2}\\s?[/.-]|spring|summer|autumn|fall|winter)\\s?['’]?)?(?:(?:19|20)\\d{2}|(?<=['’/])\\d{2})(?:\\s?[/-]\\s?(?:0[1-9]|1[0-2])\\b)?`;
const WHEN = `${ONE}(?:\\s*(?:[-–—]|to|until)\\s*(?:${ONE}|present|current|now|today|ongoing|till date|date|continuing))?`;
const ONLY_DATE = new RegExp(`^\\(?${WHEN}\\)?$`, "i"), TAIL_DATE = new RegExp(`^(.{4,}?)(?:\\s{2,}|\\s*[|,(–—-]\\s*|\\s+)(${WHEN})\\)?$`, "i");
const LIST = new Set(["skills", "languages", "interests"]);
const CONTACT_BIT = /[\w.+-]+@[\w-]+\.|\+?\d[\d\s()-]{8,}\d|(?:https?:\/\/|www\.|\b[\w-]+\.(?:com|net|org|io|dev|me|bd))/i;

// Tables, text boxes and page headers come apart first, and hidden text stays hidden no longer: it is left out.
export function convert(cv, key, country) {
  let from = cv;
  if (cv.kind === "docx") {
    if (cv.layout.hidden.length) from = readWord(change(from.word, noHidden));
    if (from.lines.some(l => l.part === "header" || l.part === "footer")) from = readWord(change(from.word, c => moveEdges(c)));
    if (from.layout.tables || from.layout.textboxes || from.layout.columns) from = readWord(change(from.word, oneColumn));
  }
  const word = build(outline(from), key, country);
  return { word, lost: lostWords(from, readWord(word)) };
}

// { name, role, contact: [..], sections: [{ title, kind, items: [{ type: "entry"|"bullet"|"date"|"text", text, date? }] }] }
export function outline(cv) {
  const kind = l => headingKind(l.text) || (CREATIVE.test(l.text) ? "other" : null);
  let lines = cv.kind === "pdf" ? humanOrder(cv, sides => untangle(sides, kind, l => l.text)) : cv.lines.filter(l => !(cv.layout.pageNumbers && l.part === "footer" && /^\W*(?:page\W*)?\d*(?:\W*of\W*\d*)?\W*$/i.test(l.text)));
  lines = lines.map(l => (l.src?.some(c => c.icon) ? { ...l, text: l.src.filter(c => !c.icon).map(c => c.c).join("").replace(/ {3,}/g, "  ").trim() } : l)).filter(l => l.text.replace(/^• ?/, "").trim());
  lines = lines.map(l => (SPACED.test(l.text) ? { ...l, wasSpaced: true, text: unspace(l) || l.text.replace(/(\S) (?=\S(?: |$))/g, "$1") } : l));
  const weight = {}; for (const l of lines) weight[Math.round(l.size)] = (weight[Math.round(l.size)] || 0) + l.text.length;
  const body = Number(Object.entries(weight).sort((a, b) => b[1] - a[1])[0]?.[0]) || 11;

  const paras = []; // printed lines of one paragraph become one again
  for (const l of lines) {
    const p = paras.at(-1);
    if (p && p.group === l.group && l.group != null && !l.bullet) p.text += (/[\p{L}]-$/u.test(p.text) && /^\p{Ll}/u.test(l.text) ? "" : " ") + l.text;
    else paras.push({ text: l.text, bullet: l.bullet, bold: l.bold, size: l.size, style: l.style, group: l.group });
  }
  const isHead = (p, i) => {
    if (p.bullet || p.text.length > 48 || ONLY_DATE.test(p.text)) return false;
    const caps = p.text === p.text.toUpperCase() && /\p{L}{3}/u.test(p.text);
    if (headingKind(p.text)) return p.bold || caps || p.style === "heading" || /:$/.test(p.text) || p.size > body * 1.06 || p.text.split(" ").length > 1;
    return i > 0 && !CONTACT_BIT.test(p.text) && !/\d/.test(p.text) && (p.style === "heading" || CREATIVE.test(p.text) || (p.bold && p.size > body * 1.15));
  };
  const named = l => headingKind(l) || headFor(l)?.toLowerCase() || null;
  const who = contact(paras, { links: [] }), title = /^(?:curriculum vitae|cv|resume|résumé|bio-?data)(?: of)?$/i;
  const out = { name: "", role: "", contact: [], sections: [] };
  let cur = null, nameAt = who.name && who.name.line < 8 ? who.name.line : -1;
  if (nameAt >= 0) out.name = who.name.text;
  const wideName = lines.slice(0, 4).find(l => l.wasSpaced && !headingKind(l.text)); // a name printed as "N A M E"
  if (wideName) { nameAt = paras.findIndex(p => p.group === wideName.group); out.name = wideName.text; }
  const under = i => i === nameAt + 1 && nameAt >= 0 && !named(paras[i].text) && !CREATIVE.test(paras[i].text) && paras[i].style !== "heading"; // the job title below the name isn't a section
  const head = (p, i) => isHead(p, i) && !under(i), found = paras.findIndex(head), first = found < 0 ? paras.length : found;
  const bits = t => t.split(/\s*[|•·]\s*|\s{2,}/).map(b => b.trim()).filter(b => b && !/^contact(?: me| details)?:?$/i.test(b));
  paras.forEach((p, i) => {
    if (i === nameAt) { const rest = p.text.replace(/^name\s*:\s*/i, "").replace(out.name, "").trim(); if (rest) out.contact.push(...bits(rest.replace(/^[|,•·-]\s*/, ""))); return; }
    if (title.test(p.text)) { if (nameAt < 0 && !out.name) out.sections.push({ title: p.text, kind: null, items: [] }); return; }
    if (head(p, i)) { cur = { title: p.text.replace(/\s*:$/, "").trim(), kind: named(p.text), items: [] }; if (cur.title === cur.title.toUpperCase() && cur.title.length > 3) cur.title = cur.title.toLowerCase().replace(/(^|[\s/-])\p{L}/gu, c => c.toUpperCase()).replace(/\b(And|Of|The|In)\b/g, w => w.toLowerCase()); out.sections.push(cur); return; }
    if (!cur || /^contact/i.test(cur.title)) {
      if (!cur && (p.bullet || out.contact.length > 5 || (!CONTACT_BIT.test(p.text) && (first === paras.length || /\b(?:19|20)\d{2}\b/.test(p.text)) && (out.role || p.text.length > 45)))) { cur = { title: "", kind: null, items: [{ type: p.bullet ? "bullet" : "text", text: p.text.replace(/^• /, "") }] }; out.sections.push(cur); return; } // no heading to go by, so none is made up
      if (p.text.length > 90 && !CONTACT_BIT.test(p.text)) { cur = { title: "Summary", kind: "summary", items: [{ type: "text", text: p.text }] }; out.sections.push(cur); return; }
      if (!cur && !out.role && !CONTACT_BIT.test(p.text) && p.text.length < 60 && !/,/.test(p.text)) { out.role = p.text; return; }
      out.contact.push(...bits(p.text.replace(/^• /, ""))); return;
    }
    const next = paras[i + 1], text = p.text.replace(/^• /, ""), tail = !p.bullet && (t => (t && !/(?:\band|&|[-–—]|\b(?:19|20)\d{2})$/i.test(t[1]) ? t : null))(TAIL_DATE.exec(text));
    if (p.bullet) cur.items.push({ type: "bullet", text });
    else if (ONLY_DATE.test(text)) { const e = cur.items.at(-1); if (e?.type === "entry" && !e.date) e.date = text; else cur.items.push({ type: "date", text }); }
    else if (tail && text.length < 170 && !LIST.has(cur.kind)) cur.items.push({ type: "entry", text: tail[1].trim(), date: tail[2] });
    else if (text.length < 110 && !LIST.has(cur.kind) && cur.kind !== "summary" && (p.bold || (next?.bullet && cur.items.at(-1)?.type !== "text"))) cur.items.push({ type: "entry", text });
    else cur.items.push({ type: "text", text });
  });
  out.sections = out.sections.filter(s => s.items.length || !/^contact/i.test(s.title));
  for (const s of out.sections) if (LIST.has(s.kind) && s.items.length > 2 && s.items.every(i => i.type !== "entry" && i.text.length < 42)) s.items = [{ type: "text", text: s.items.map(i => i.text.replace(/[,;]$/, "")).join(", ") }];
  return out;
}

/* ---------- the Word file ---------- */

export const TEMPLATES = {
  classic: { name: "Classic", note: "Times New Roman, centered name", font: "Times New Roman", size: 22, title: 40, head: 24, margin: 1134, center: true, rule: true, color: "000000", gap: 1 },
  modern: { name: "Modern", note: "Arial, blue headings", font: "Arial", size: 21, title: 48, head: 25, margin: 1134, color: "1B3FAB", gap: 1.1 },
  compact: { name: "Compact", note: "Calibri, fits more on a page", font: "Calibri", size: 21, title: 36, head: 23, margin: 907, rule: true, color: "1F2937", gap: 0.6 },
};
const esc = s => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"', HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

export function build(o, key, country = "BD") {
  const t = TEMPLATES[key], letter = country === "US", [pw, ph] = letter ? [12240, 15840] : [11906, 16838], wide = pw - 2 * t.margin, links = [];
  const run = (s, pr = "") => `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ""}<w:t xml:space="preserve">${esc(s)}</w:t></w:r>`;
  const linked = (s, pr) => { // web and mail addresses stay readable as text and also work as links
    let out = "", at = 0;
    for (const m of s.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+|(?:https?:\/\/)?(?:www\.)?(?:[\w-]+\.)+(?:com|net|org|io|dev|me|bd|edu|gov|co)(?:\/[^\s,|;)]*)?/gi)) {
      const url = m[0].includes("@") ? "mailto:" + m[0] : /^https?:/i.test(m[0]) ? m[0] : "https://" + m[0];
      if (!links.includes(url)) links.push(url);
      out += (m.index > at ? run(s.slice(at, m.index), pr) : "") + `<w:hyperlink r:id="rIdL${links.indexOf(url)}">${run(m[0], pr)}</w:hyperlink>`; at = m.index + m[0].length;
    }
    return out + (at < s.length ? run(s.slice(at), pr) : "");
  };
  const p = (style, inner, pr = "") => `<w:p><w:pPr><w:pStyle w:val="${style}"/>${pr}</w:pPr>${inner}</w:p>`, gap = n => Math.round(n * t.gap);
  const body = [];
  if (o.name) body.push(p("Title", run(o.name)));
  if (o.role) body.push(p("Role", run(o.role)));
  if (o.contact.length) body.push(p("Contact", o.contact.map(c => linked(c)).join(run(" | "))));
  for (const s of o.sections) {
    if (s.title) body.push(p("Heading1", run(s.title)));
    s.items.forEach((i, n) => {
      if (i.type === "entry") body.push(p("Entry", run(i.text) + (i.date ? `<w:r><w:tab/></w:r>${run(i.date, '<w:b w:val="0"/>')}` : "")));
      else if (i.type === "bullet") body.push(p("ListBullet", linked(i.text)));
      else body.push(p("Normal", linked(i.text)));
    });
  }
  const st = (id, name, ppr, rpr, base = "Normal") => `<w:style w:type="paragraph"${id === "Normal" ? ' w:default="1"' : ""} w:styleId="${id}"><w:name w:val="${name}"/>${id === "Normal" ? "" : `<w:basedOn w:val="${base}"/>`}<w:qFormat/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`, jc = t.center ? '<w:jc w:val="center"/>' : "";
  const styles = `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${t.font}" w:hAnsi="${t.font}" w:cs="${t.font}" w:eastAsia="${t.font}"/><w:sz w:val="${t.size}"/><w:szCs w:val="${t.size}"/><w:lang w:val="en-${letter ? "US" : "GB"}"/></w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults>`
    + st("Normal", "Normal", `<w:spacing w:before="0" w:after="${gap(60)}" w:line="${t.gap < 0.8 ? 252 : 268}" w:lineRule="auto"/>`, "")
    + st("Title", "Title", `<w:spacing w:before="0" w:after="${gap(20)}"/>${jc}`, `<w:b/><w:color w:val="${t.color}"/><w:sz w:val="${t.title}"/><w:szCs w:val="${t.title}"/>`)
    + st("Role", "Role", `<w:spacing w:before="0" w:after="${gap(40)}"/>${jc}`, `<w:sz w:val="${t.size + 3}"/>`)
    + st("Contact", "Contact", `<w:spacing w:before="0" w:after="${gap(100)}"/>${jc}`, "")
    + st("Heading1", "heading 1", `<w:keepNext/>${t.rule ? `<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="${t.color}"/></w:pBdr>` : ""}<w:spacing w:before="${gap(220)}" w:after="${gap(80)}"/><w:outlineLvl w:val="0"/>`, `<w:b/><w:color w:val="${t.color}"/><w:sz w:val="${t.head}"/><w:szCs w:val="${t.head}"/>`)
    + st("Entry", "Entry", `<w:keepNext/><w:tabs><w:tab w:val="right" w:pos="${wide}"/></w:tabs><w:spacing w:before="${gap(80)}" w:after="${gap(30)}"/>`, "<w:b/>")
    + st("ListBullet", "List Bullet", `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr><w:spacing w:before="0" w:after="${gap(36)}"/><w:ind w:left="340" w:hanging="227"/>`, "") + "</w:styles>";
  const rel = (id, type, target, ext) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${esc(target)}"${ext ? ' TargetMode="External"' : ""}/>`, RELS = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';
  const now = new Date().toISOString().slice(0, 19) + "Z", CT = "application/vnd.openxmlformats-officedocument.wordprocessingml.";
  return new WordFile(new Map([
    ["[Content_Types].xml", `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${CT}document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${CT}styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${CT}numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`],
    ["_rels/.rels", `${HEAD}${RELS}${rel("rId1", "officeDocument", "word/document.xml")}<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`],
    ["docProps/core.xml", `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc((o.name || "My") + " CV")}</dc:title><dc:creator>${esc(o.name || "")}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created></cp:coreProperties>`],
    ["word/_rels/document.xml.rels", `${HEAD}${RELS}${rel("rIdS", "styles", "styles.xml")}${rel("rIdN", "numbering", "numbering.xml")}${links.map((u, i) => rel("rIdL" + i, "hyperlink", u, true)).join("")}</Relationships>`],
    ["word/styles.xml", styles],
    ["word/numbering.xml", `${HEAD}<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="340" w:hanging="227"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`],
    ["word/document.xml", `${HEAD}<w:document ${NS}><w:body>${body.join("")}<w:sectPr><w:pgSz w:w="${pw}" w:h="${ph}"/><w:pgMar w:top="${t.margin}" w:right="${t.margin}" w:bottom="${t.margin}" w:left="${t.margin}" w:header="500" w:footer="500" w:gutter="0"/></w:sectPr></w:body></w:document>`],
  ])).numbered();
}

// Words that are in the first CV but not in the second. Should be empty after changing the template. The words "Contact" and
// "Curriculum vitae" and repeated page headers are left out on purpose.
export function lostWords(before, after) {
  const words = cv => cv.lines.filter(l => !(cv.kind === "pdf" && l.part !== "body")).map(l => (l.src?.some(c => c.icon) ? l.src.filter(c => !c.icon).map(c => c.c).join("") : l.text)).map(t => (SPACED.test(t) ? t.replace(/ /g, "") : t)).filter(t => !/^(?:contact(?: (?:me|details?|information|info))?|curriculum vitae|cv|resume|résumé|bio-?data)\s*:?$/i.test(t)).join(" ").toLowerCase().match(/[\p{L}\p{N}]+/gu) || [], bag = new Map(), joined = words(after).join("");
  for (const w of words(after)) bag.set(w, (bag.get(w) || 0) + 1);
  return words(before).filter(w => { if (w === "contact") return false; const n = bag.get(w) || 0; if (n) { bag.set(w, n - 1); return false; } return !joined.includes(w); });
}
