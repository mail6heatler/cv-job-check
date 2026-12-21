// Text helpers: HTML to text, requirements, dates, and the tidy job record.
import * as cheerio from "cheerio";

const BLOCK = "p,div,section,article,ul,ol,table,tr,blockquote,dl,dt,dd,pre,address";

// HTML to plain text that keeps headings ("## ") and bullets ("- ").
export function toText(html) {
  const $ = cheerio.load(`<main id="x">${html || ""}</main>`);
  const root = $("#x");
  root.find("script,style,noscript,svg,iframe,template").remove();
  root.find("br").replaceWith("\n");
  root.find("p,div").each((_, el) => { // a line that is only bold text acts as a heading
    const e = $(el), t = e.text().trim();
    if (t && t.length < 90 && !e.children("p,div,ul,ol").length && e.find("strong,b").text().trim() === t) e.prepend("## ");
  });
  root.find("h1,h2,h3,h4,h5,h6").each((_, el) => { const e = $(el); if (e.text().trim()) { e.prepend("\n## "); e.append("\n"); } });
  root.find("li").each((_, el) => { $(el).prepend("\n- "); $(el).append("\n"); });
  root.find(BLOCK).each((_, el) => { $(el).prepend("\n"); $(el).append("\n"); });
  return tidy(root.text());
}

export function tidy(s) {
  return s.replace(/\r/g, "").replace(/[ \t\u00a0\u200b]+/g, " ").replace(/ *\n */g, "\n")
    .replace(/^[•●▪◦‣·*–✓✔➤►] ?/gm, "- ").replace(/^- ?\n+(?=\S)/gm, "- ").replace(/^(- |## )(?:## |- )+/gm, "$1")
    .replace(/^(?:-|##) *$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
}

const NEED = /\b(require(?:ments?|d)?|qualifications?|must[- ]haves?|(?:nice|good)[- ]to[- ]haves?|love (?:it )?if you|bonus points|essential|desir(?:ed|able)|you(?:'|’)?ll need|you(?:'|’)?ll bring|you bring|you have|who you are|about you|looking for|(?:your|key|technical|required|preferred) (?:skills|experience|profile|background)|skills|education(?:al)?|(?<!\b(?:user|customer|candidate|employee|client|guest|digital|our) )experience|ideal candidate|good fit|competenc(?:y|ies))\b|যোগ্যতা|অভিজ্ঞতা|দক্ষতা/i;
const LABEL = /^(?:(?:education|experience|skills?)(?:al)?(?: required| requirements?| qualifications?)?|additional requirements?|requirements?|qualifications?|age|শিক্ষাগত যোগ্যতা|অভিজ্ঞতা|দক্ষতা|বয়স)$/i; // a page label with its value on the next lines
const OTHER = /^(?:responsibilit|job (?:context|desc|loc|nature|shift|type|resp)|compensation|benefits?|other benefits|salary|location|work ?place|employment|published|posted|vacanc|gender|company|about|share|apply|report|similar|related|read before|deadline|application)/i;
const isHead = l => l.startsWith("## ") || (/[:：]$/.test(l) && l.length < 80 && !l.startsWith("- "));

export function findRequirements(text) {
  const out = []; let on = false, label = null, left = 0, first = false, dots = 0;
  for (const line of text.split("\n").map(l => l.trim()).filter(Boolean)) {
    if (/^(?:additional )?(?:requirements?|qualifications?)$/i.test(line)) { on = first = true; label = null; dots = 0; continue; }
    if (LABEL.test(line)) { label = line; left = 8; on = false; continue; }
    if (isHead(line)) { on = first = NEED.test(line); label = null; dots = 0; continue; }
    let item = line.replace(/^- /, "");
    if (label) {
      if (OTHER.test(line) || line.length > 200 || !left--) { label = null; continue; }
      item = `${label}: ${item}`; if (!out.includes(item)) out.push(item); continue;
    }
    if (line.startsWith("- ")) dots++; else if (dots > 1) on = false; // plain text after a bullet list starts something new
    if (on && OTHER.test(line) && line.length < 40) { on = false; continue; }
    if (/^#LI-/i.test(item)) continue; // a LinkedIn tag, not a requirement
    if (on && (line.startsWith("- ") || (item.length > 1 && item.length < (first ? 500 : 260))) && !out.includes(item)) out.push(item);
    first = false;
  }
  return out.slice(0, 40);
}

const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
const DATE = `(\\d{1,2}(?:st|nd|rd|th)? ${MONTH}\\.?,? \\d{4}|${MONTH}\\.? \\d{1,2}(?:st|nd|rd|th)?,? \\d{4}|\\d{4}-\\d{2}-\\d{2})`;
export function findDeadline(text) {
  const m = new RegExp(`(?:deadline|apply (?:by|before)|closing date|last date|applications? close[sd]?)[^\\n]{0,40}?\\n{0,2}[^\\n]{0,20}?${DATE}`, "i").exec(text);
  return m ? day(m[1]) : null;
}
// "en-CA" prints dates as 2027-01-12. A zone matters because 18:00 UTC is already the next day in Dhaka.
export function day(v, zone) {
  if (v == null || v === "") return null;
  const plain = String(v).replace(/(\d)(st|nd|rd|th)\b/gi, "$1");
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(plain);
  if (iso && !(zone && /T.*(?:Z|[+-]\d{2}:?\d{2})$/.test(plain))) return iso[1];
  if (iso) return isNaN(new Date(plain)) ? iso[1] : new Date(plain).toLocaleDateString("en-CA", { timeZone: zone });
  const d = new Date(typeof v === "number" ? v : `${plain} UTC`);
  return isNaN(d) ? null : d.toISOString().slice(0, 10);
}

export const CLOSED = /(no longer accepting applications|(?:job|position|posting|vacancy) (?:has been |is )?(?:filled|closed|expired|no longer (?:available|open|active))|this job has expired)/i;

export function record(f) {
  const description = f.description || "";
  const deadline = f.deadline || findDeadline(description);
  const today = new Date().toISOString().slice(0, 10);
  const job = {
    title: clean(f.title), company: clean(f.company), location: clean(f.location), type: clean(f.type), salary: clean(f.salary),
    posted: f.posted || null, deadline, closed: Boolean(deadline && deadline < today) || Boolean(f.closed),
    requirements: findRequirements(description), description,
  };
  const age = job.posted ? Math.floor((Date.parse(today) - Date.parse(job.posted)) / 864e5) : 0;
  if (age > 60 && !deadline) job.note = `Posted ${age} days ago with no deadline shown, so check that it's still open.`;
  const missing = ["title", "company", "location", "deadline"].filter(k => !job[k]);
  if (!job.requirements.length) missing.push("requirements");
  return { status: job.title && description.length >= 300 ? "read" : "partial", method: f.method, job, missing };
}
export const clean = v => (v == null ? null : cheerio.load(`<i>${String(v)}</i>`)("i").first().text().replace(/\s+/g, " ").trim() || null);
export const paste = (reason, message) => ({ status: "paste", reason, message });
