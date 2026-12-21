// Compares a job post with a CV. It only looks for words, so it can say "this isn't on your CV", never "you can't do this".
import { SKILLS } from "./skills.js";
import { findDates, findRanges, sectionOf } from "./checks.js";

const esc = s => s.replace(/[.+^${}()|[\]\\/]/g, "\\$&"); // "?" stays: it marks the letter that differs between British and American spelling
const compile = words => {
  const make = (list, flags) => { const src = list.map(w => (w.length === 1 ? "(?<![/&])" : "") + esc(w).replace(/\\?\*/g, "[a-z]*").replace(/i\?/g, "i[sz]").replace(/n\?/g, "n[cs]").replace(/ /g, "[\\s-]+")).join("|"); return src && new RegExp(`(?<![\\p{L}\\p{N}_#+])(?:${src})(?![\\p{L}\\p{N}_#+]|[.](?:js|net|com)\\b)`, flags); };
  const exact = words.filter(w => /^=/.test(w)).map(w => w.replace(/^[=+]+/, "")), loose = words.filter(w => !/^=/.test(w));
  return [make(exact, "gu"), make(loose, "giu")].filter(Boolean);
};
const LEXICON = SKILLS.map(s => { const words = s.split("|"), shy = /^=?\+/.test(words[0]); return { name: words[0].replace(/^[=+]+/, "").replace(/\*$/, ""), shy, res: compile(words.map((w, i) => (i ? w : w.replace("+", "")))), sure: shy && words.length > 1 ? compile(words.slice(1)) : [] }; });
const NICE = { Prototyp: "Prototyping", Brand: "Branding", "Video edit": "Video editing", "Graphic design": "Graphic design", "3D model": "3D modelling", Budget: "Budgeting", Audit: "Auditing", Invoic: "Invoicing", Negotiat: "Negotiation", "Content writ": "Content writing", "Key account": "Key accounts", Recruit: "Recruiting", "Lesson plan": "Lesson planning", Survey: "Surveys", Counsel: "Counselling", Facilitat: "Facilitation", Diagnos: "Diagnosis", Multitask: "Multitasking", Adaptab: "Adaptability", "Work": "Working under pressure", Mentor: "Mentoring", "Penetration test": "Penetration testing", Network: "Networking", Firewall: "Firewalls", Textile: "Textiles", Warehouse: "Warehousing", "Financial report": "Financial reporting", "Financial model": "Financial modelling", "Quantity survey": "Quantity surveying", "Unit test": "Unit testing", "A/B test": "A/B testing", "REST API": "REST APIs", "Pivot table": "Pivot tables", "Internal control": "Internal controls", WebSocket: "WebSockets", "Travel arrangement": "Travel arrangements", Wireframe: "Wireframes", "Work* under pressure": "Working under pressure" };
for (const s of LEXICON) s.name = NICE[s.name] || s.name;

function hits(s, text) {
  const out = []; for (const re of s.res) for (const m of text.matchAll(re)) out.push([m.index, m.index + m[0].length]);
  if (!s.shy || !out.length) return out;
  const sure = s.sure.flatMap(re => [...text.matchAll(re)].map(m => m.index)), beside = LEXICON.filter(o => o !== s && !o.shy); // "Go" counts in "Python, Go, SQL", not in "Go to market"
  return out.filter(([a, b]) => sure.includes(a) || ((/[,/|(•:]\s*$|\b(?:and|or|in|with)\s+$/.test(text.slice(0, a)) || /^(?:• )?$/.test(text.slice(0, a))) && /^\s*(?:[,/|).;]|and\b|or\b|$)/.test(text.slice(b)) && beside.some(o => o.res.some(re => { re.lastIndex = 0; return re.test(text.slice(Math.max(0, a - 40), b + 40)); }))));
}
const NOT_SKILL = new Set("WEB APP SAAS CGPA GPA MCA SSC HSC BBA MBA BSC MSC BSS MSS BA MA PHD CV UK US USA UAE EU UN NGO INGO BD AM PM BDT TK USD EUR GBP OK FAQ CEO CTO CFO COO MD VP HOD KPI KPIS SLA SOP SOPS JD ID NID TBD NB DOB PC TV BSCENG EEE CSE ICE ETE IPE LLB CA ASAP ETC EOE EEO LGBTQ PTO WFH URL HTTP HTTPS WWW PDF DOC DOCX A4 LTD PLC INC LLC II III IV Q1 Q2 Q3 Q4 FT PT BUET DU NSU IUB AIUB AND OR THE NOT MUST WE YOU ALL ANY NO".split(" "));

const SKIP = /\b(?:benefits?|compensation|salary|perks|what we offer|we offer|about (?:us|the company|company)|company (?:overview|information|profile)|who we are|equal opportunity|how to apply|apply (?:now|procedure|instruction)|read before|location|workplace)\b/i;
const WANT = /\b(?:require|qualif|skill|must|essential|need|you have|you bring|who you are|about you|looking for|expertise|experience|education|knowledge|competenc)/i, EXTRA = /\b(?:nice to have|good to have|preferred|preferable|preferably|bonus|a plus|is plus|added advantage|advantage|desir(?:ed|able)|optional|ideally)\b/i;

// What the job asks for: [{ name, need: "must"|"nice"|"mentioned", quote }]
export function wanted(job) {
  const found = new Map(), lines = [], text = [job.title || "", ...(job.description || "").split("\n")];
  let head = "";
  text.forEach((raw, i) => { const l = raw.trim(); if (!l) return; if (l.startsWith("## ") || (/[:：]$/.test(l) && l.length < 80 && !l.startsWith("- "))) { head = l.replace(/^## /, ""); if (l.length < 60) return; } if (SKIP.test(head)) return; lines.push({ t: l.replace(/^(?:- |## )/, ""), need: EXTRA.test(head) || EXTRA.test(l) ? "nice" : i === 0 ? "mentioned" : WANT.test(head) || (job.requirements || []).includes(l.replace(/^- /, "")) ? "must" : "mentioned" }); });
  for (const r of job.requirements || []) if (!lines.some(l => l.t === r)) lines.push({ t: r, need: EXTRA.test(r) ? "nice" : "must" });
  const rank = { must: 0, nice: 1, mentioned: 2 }, add = (name, s, l) => { const was = found.get(name); if (!was || rank[l.need] < rank[was.need]) found.set(name, { name, s, need: l.need, quote: l.t.length > 170 ? l.t.slice(0, 167).trimEnd() + "…" : l.t }); };
  for (const l of lines) {
    const got = LEXICON.flatMap(s => hits(s, l.t).map(h => ({ s, h }))), taken = got.map(g => g.h); // "SQL" inside "SQL Server" isn't a second skill
    for (const { s, h } of got) if (!got.some(o => o.s !== s && o.h[0] <= h[0] && o.h[1] >= h[1] && o.h[1] - o.h[0] > h[1] - h[0])) add(s.name, s, l);
    if (l.need === "mentioned") continue;
    for (const m of l.t.matchAll(/(?<![\p{L}\p{N}.-])(?:[A-Z]{2,6}\d{0,4}|[A-Z][a-z]+[A-Z][A-Za-z]+|ISO \d{4,5})(?![\p{L}\p{N}-])/gu)) { // short names and tools we don't know, such as "NEBOSH"
      const a = m.index, b = a + m[0].length; if (NOT_SKILL.has(m[0].toUpperCase()) || taken.some(([x, y]) => a < y && b > x) || (l.t === l.t.toUpperCase() && l.t.split(" ").length > 3)) continue;
      add(m[0], { name: m[0], res: compile(["=" + m[0]]), sure: [] }, l);
    }
  }
  return [...found.values()].sort((a, b) => rank[a.need] - rank[b.need]);
}

const DEGREE = [["PhD", 4, /\bph\.?\s?d\b|doctorate/i], ["Master's degree", 3, /\bmaster(?:'|’)?s?\b(?! (?:the|of ceremon))|\bm\.?sc\b|\bmba\b|\bm\.?a\b\.?(?= in)|\bm\.?com\b|\bm\.?s\.?s\b/i], ["Bachelor's degree", 2, /\bbachelor|\bb\.?sc\b|\bbba\b|\bb\.?com\b|\bb\.?a\b\.?(?= in|,)|\bb\.?s\.?s\b|\bhonou?rs\b|\bgraduat(?:e|ion)\b(?! student)|\bundergraduate degree/i], ["Diploma", 1, /\bdiploma/i], ["HSC", 0, /\bh\.?s\.?c\b|higher secondary|a[- ]levels?\b/i]];
export function yearsOf(cv, now = new Date()) { // work time in the Experience section, with overlaps counted once
  let kind = null; const work = new Set(); cv.lines.forEach((l, i) => { const k = !l.bullet && sectionOf(l.text) && (l.bold || l.style === "heading" || l.text === l.text.toUpperCase() || /:$/.test(l.text) || l.text.split(" ").length < 4) ? sectionOf(l.text) : null; if (k) kind = k; else if (kind === "experience") work.add(i); });
  const spans = findRanges(cv.lines, findDates(cv.lines), now).filter(r => work.has(r.line) && r.b >= r.a).sort((a, b) => a.a - b.a); let months = 0, end = -Infinity;
  for (const r of spans) { months += Math.max(0, r.b + 1 - Math.max(r.a, end)); end = Math.max(end, r.b + 1); }
  return spans.length ? months / 12 : null;
}
export function compare(job, cv, now) {
  const skills = wanted(job).map(w => {
    const marks = cv.lines.flatMap((l, line) => hits(w.s, l.text).map(([start, end]) => ({ line, start, end })));
    return { name: w.name, need: w.need, quote: w.quote, marks };
  });
  const ask = [...(job.requirements || []), job.description || ""].join("\n"), y = /(?:at least |minimum (?:of )?|min\.? )?(\d{1,2})\s*(?:\+|(?:-|–|to)\s*(\d{1,2}))?\s*\+?\s*(?:years?|yrs?)(?! old)(?=[^.\n]{0,60}(?:experience|exp\b|work))|experience[^.\n]{0,25}?(\d{1,2})\s*(?:\+|(?:-|–|to)\s*(\d{1,2}))?\s*(?:years?|yrs?)/i.exec(ask);
  const years = y ? { min: Number(y[1] ?? y[3]), max: Number(y[2] ?? y[4]) || null, have: yearsOf(cv, now) } : null;
  const req = (job.requirements || []).filter(r => !EXTRA.test(r)).join("\n") || ask, asked = DEGREE.filter(d => d[2].test(req)).sort((a, b) => a[1] - b[1])[0], have = DEGREE.find(d => cv.lines.some(l => d[2].test(l.text)));
  const must = skills.filter(s => s.need === "must");
  return { skills, years, degree: asked ? { asked: asked[0], have: have?.[0] || null, ok: Boolean(have) && have[1] >= asked[1] } : null, count: { found: skills.filter(s => s.marks.length).length, all: skills.length, mustFound: must.filter(s => s.marks.length).length, must: must.length } };
}
