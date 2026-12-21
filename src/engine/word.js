// A Word file kept open for editing: its parts as text, with a number on every paragraph so the screen and the file stay in step.
// Nothing here changes a file you already have. Each edit returns a new WordFile, which is what makes Undo safe.
import { CvError } from "./errors.js";

let xmlTools = { Parser: globalThis.DOMParser, Serializer: globalThis.XMLSerializer };
export const useXml = t => { xmlTools = t; }; // the tests run outside a browser and bring their own
export const parseXml = s => new xmlTools.Parser().parseFromString(s, "application/xml");
export const writeXml = d => { const s = new xmlTools.Serializer().serializeToString(d); return s.startsWith("<?xml") ? s : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + s; };

export const kids = n => Array.from(n?.childNodes || []);
export const kid = (n, name) => kids(n).find(c => c.nodeName === name);
export const all = (n, name) => (n ? Array.from(n.getElementsByTagName(name)) : []);
export const val = n => n?.getAttribute?.("w:val");
export const on = n => Boolean(n) && !/^(0|false|off|none)$/i.test(val(n) || "");
export const drop = n => n?.parentNode?.removeChild(n);
export const under = (n, name) => { for (let p = n?.parentNode; p; p = p.parentNode) if (p.nodeName === name) return p; return null; };
export const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
export const make = (doc, name, attrs = {}) => { const e = doc.createElementNS(W, name); for (const [k, v] of Object.entries(attrs)) e.setAttributeNS(W, k, v); return e; };

const PAGE = /^word\/(?:document|header\d*|footer\d*)\.xml$/;

export class WordFile {
  constructor(parts) { this.parts = parts; }
  text(path) { const p = this.parts.get(path); return typeof p === "string" ? p : null; }
  xml(path) { const s = this.text(path); return s ? parseXml(s) : null; }
  with(changes) { const parts = new Map(this.parts); for (const [k, v] of changes) if (v == null) parts.delete(k); else parts.set(k, v); return new WordFile(parts); }

  static async open(data, JSZip) {
    let zip;
    try { zip = await JSZip.loadAsync(data); } catch { throw new CvError("This DOCX is damaged or isn't really a Word file. Open it in Word, save it again and try the new file."); }
    const parts = new Map();
    for (const f of Object.values(zip.files)) if (!f.dir) parts.set(f.name, /\.(?:xml|rels)$/i.test(f.name) ? await f.async("string") : await f.async("uint8array"));
    if (!parts.get("word/document.xml")) throw new CvError("This file doesn't have the parts of a Word document. Save it as .docx again and try the new file.");
    return new WordFile(parts).numbered();
  }
  numbered() { // gives every paragraph an id, and drops spell-check marks that split words into pieces
    let n = Math.max(0, ...[...this.parts].filter(([p]) => PAGE.test(p)).flatMap(([, s]) => [...s.matchAll(/ cvid="(\d+)"/g)].map(m => Number(m[1]))));
    const out = [];
    for (const path of [...this.parts.keys()].filter(p => PAGE.test(p))) {
      const doc = this.xml(path); if (!doc?.documentElement) continue;
      for (const p of all(doc, "w:p")) if (!p.getAttribute("cvid")) p.setAttribute("cvid", String(++n));
      out.push([path, writeXml(doc)]);
    }
    return this.with(out);
  }
  async zip(JSZip, type = "blob", parts = this.parts) {
    const z = new JSZip();
    for (const [path, d] of parts) z.file(path, typeof d === "string" ? d.replace(/ cvid="\d+"/g, "") : d);
    return z.generateAsync({ type, compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  }
  // A copy only for drawing: each paragraph gets a bookmark, which the preview turns into something we can find again.
  // Floating text boxes are not drawn by the preview, so they become bordered boxes in place.
  forScreen() {
    const out = [];
    for (const path of [...this.parts.keys()].filter(p => PAGE.test(p))) {
      const doc = this.xml(path);
      for (const f of all(doc, "mc:Fallback")) if (all(f.parentNode, "w:txbxContent").length) drop(f);
      for (const box of all(doc, "w:txbxContent")) {
        const host = under(box, "w:p"); if (!host?.parentNode) continue;
        const shape = [box, ...function* () { for (let p = box.parentNode; p && p !== host; p = p.parentNode) yield p; }()].findLast(n => ["mc:AlternateContent", "w:drawing", "w:pict"].includes(n.nodeName));
        const t = make(doc, "w:tbl"), pr = make(doc, "w:tblPr"), b = make(doc, "w:tblBorders"), tr = make(doc, "w:tr"), tc = make(doc, "w:tc");
        for (const side of ["top", "left", "bottom", "right"]) b.appendChild(make(doc, "w:" + side, { "w:val": "single", "w:sz": "6", "w:color": "8A8FB0" }));
        pr.appendChild(make(doc, "w:tblW", { "w:w": "5000", "w:type": "pct" })); pr.appendChild(b); t.appendChild(pr); t.appendChild(tr); tr.appendChild(tc);
        for (const c of kids(box)) tc.appendChild(c);
        host.parentNode.insertBefore(t, host.nextSibling); drop(shape || box);
      }
      for (const p of all(doc, "w:p")) { const id = p.getAttribute("cvid"); if (id) p.insertBefore(make(doc, "w:bookmarkStart", { "w:id": "9" + id, "w:name": "cvp" + id }), kid(p, "w:pPr")?.nextSibling || (kid(p, "w:pPr") ? null : p.firstChild)); }
      out.push([path, writeXml(doc)]);
    }
    return this.with(out);
  }
}
