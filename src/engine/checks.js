// Turns what read.js found into findings. Pure functions: the same CV always gives the same result, with no AI and no network.
//
// Finding: { id, level: "red" | "amber" | "blue", title, why, fix, sources: [keys of SOURCES], marks: [{ line, start, end }] }
//   red   can stop an ATS from reading part of the CV
//   amber risky, or missing something most readers look for
//   blue  wording and polish
// An empty "sources" list means it is our own common sense, and the page says so.

const count = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const whole = (lines, i) => ({ line: i, start: 0, end: lines[i].text.length });

/* ---------- sections ---------- */

const PRE = "(?:(?:work|working|professional|relevant|related|industry|job|career|employment|internship|teaching|research|clinical|healthcare|academic|practical|additional|other|project|leadership|volunteer(?:ing)?|key|core|technical|computer|it|soft|hard|language|programming|digital|personal|selected|notable|major|extra-?curricular|educational|executive)\\s+)*";
const KINDS = [
  ["experience", `^${PRE}(?:experiences?|history|internships?|employment)$`],
  ["education", "^(?:education(?:al)?|academics?|academic (?:background|qualifications?|history|record|details))(?: (?:background|qualifications?|history|details|information))?$"],
  ["skills", `^${PRE}(?:skills?(?: ?set)?|skills summary|competenc(?:y|ies)|proficienc(?:y|ies)|technologies|tools|expertise|strengths)$`],
  ["projects", `^${PRE}(?:projects?|project work|thesis|capstone(?: project)?)$`],
  ["summary", "^(?:professional |career |executive |personal )?(?:summary|profile|objective|statement|about me|about|introduction)$"],
  ["certifications", "^(?:professional )?(?:licen[sc]es?|certifications?|certificates?|training|trainings|courses?|courses? taken|training summary|workshops?)$"],
  ["languages", "^(?:languages?|language (?:proficiency|skills))$"],
  ["awards", "^(?:awards?|honou?rs?|achievements?|accomplishments?|scholarships?|recognition)$"],
  ["publications", "^(?:(?:selected |journal |conference )?(?:publications?|papers|presentations?|talks)|research|conferences?|patents?|writing|grants?|research interests?)$"],
  ["activities", "^(?:(?:extra-?curricular |leadership |volunteer |social |other )?activit(?:y|ies)|extra-?curriculars?|volunteering|volunteer(?: work)?|leadership|(?:professional )?(?:memberships?|affiliations?|service)|community(?: service)?|program committees?|teaching|mentoring)$"],
  ["interests", "^(?:interests?|hobbies|hobby|interests? and hobbies)$"],
  ["references", "^(?:references?|referees?|reference)$"],
  ["personal", "^(?:personal (?:details?|information|info|data|profile)|contact(?: (?:details?|information|info|me))?|bio-?data|declaration)$"],
].map(([k, r]) => [k, new RegExp(r, "i")]);
export const CREATIVE = /^(?:my (?:journey|story|path|toolbox|toolkit|superpowers|adventures?|world|life)|what i(?:'|’)?(?:ve)? (?:do|did|done|know|bring|love|can do|studied|learned)|where i(?:'|’)?(?:ve)? (?:been|worked|studied|learned)|who (?:i am|am i)|(?:career )?highlights|things i(?:'|’)?(?:ve)? (?:built|made|love|do)|toolbox|toolkit|superpowers|arsenal|adventures?|the story so far|hello|hi there)[!.:]?$/i;

const HEAD = [[/toolbox|toolkit|superpower/i, "Skills"], [/journey|where i(?:'|’)?ve worked/i, "Experience"], [/studied|learned/i, "Education"]]; // only names that can mean one thing; for the rest we ask
export const headFor = t => HEAD.find(([re]) => re.test(t))?.[1];
export const sectionOf = t => headingKind(t) || headFor(t)?.toLowerCase() || null; // also understands "My journey"

const unspace = s => (/^(?:\S )+\S$/.test(s) && s.length > 6 ? s.replace(/ {2,}/g, "\u0001").replace(/ /g, "").replace(/\u0001/g, " ") : s);
export function headingKind(text) {
  let t = unspace(text.trim()).replace(/^[^\p{L}]+|[^\p{L})]+$/gu, "").trim();
  if (!t || t.length > 48 || /[@\d]/.test(t)) return null;
  const parts = t.split(/\s*(?:&|\band\b|,|\/|\||\+)\s*/i).filter(Boolean);
  if (parts.length > 4) return null;
  for (const [k, re] of KINDS) if (re.test(t) || re.test(parts[0]) || (parts.length > 1 && re.test(parts.at(-1)) && parts.every(p => p.split(" ").length < 4))) return k;
  return null;
}

function findSections(lines) {
  const out = [];
  lines.forEach((l, i) => {
    if (l.bullet || l.part === "header" || l.part === "footer") return;
    const kind = headingKind(l.text);
    // One plain word in the middle of a list (such as "Research") isn't a heading unless it looks like one.
    if (kind && (l.bold || l.style === "heading" || l.text === l.text.toUpperCase() || /:$/.test(l.text) || l.size > (lines[i + 1]?.size || 0) + 0.4 || l.text.split(" ").length > 1 || !["publications", "languages", "summary"].includes(kind))) out.push({ kind, line: i });
    else { const m = /^([\p{L} &]{4,30}):\s+\S/u.exec(l.text), k = m && headingKind(m[1]); if (k && ["skills", "languages", "interests"].includes(k)) out.push({ kind: k, line: i, inline: true }); }
  });
  const full = out.filter(s => !s.inline);
  full.forEach((s, n) => { s.end = full[n + 1]?.line ?? lines.length; });
  out.filter(s => s.inline).forEach(s => { s.end = s.line + 1; });
  return out;
}

/* ---------- dates ---------- */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MW = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DATE = new RegExp([
  `(?<day>\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?<dm>${MW})\\.?,?\\s+(?<dy>(?:19|20)\\d{2})\\b)`,
  `(?<word>\\b(?<wm>${MW})(?<dot>\\.)?,?\\s*(?:(?<wy>(?:19|20)\\d{2})|['’](?<sy>\\d{2}))\\b)`,
  "(?<full>\\b\\d{1,2}[/.-]\\d{1,2}[/.-](?:19|20)\\d{2}\\b)",
  "(?<iso>\\b(?<iy>(?:19|20)\\d{2})[/-](?<im>0[1-9]|1[0-2])\\b(?![/-]\\d))",
  "(?<num>\\b(?<nm>0?[1-9]|1[0-2])\\s?[/.-]\\s?(?<ny>(?:19|20)\\d{2})\\b)",
  "(?<short>\\b(?<hm>0[1-9]|1[0-2])/(?<hy>\\d{2})\\b(?![/\\d]))",
  "(?<season>\\b(?:spring|summer|fall|autumn|winter)\\s+(?<ey>(?:19|20)\\d{2})\\b)",
  "(?<year>\\b(?:19|20)\\d{2}\\b)",
].join("|"), "gi");

export function findDates(lines) {
  const out = [];
  lines.forEach((l, line) => {
    if (/birth|\bd\.?o\.?b\b/i.test(l.text)) return;
    for (const m of l.text.matchAll(DATE)) {
      const g = m.groups, month = s => MONTHS.indexOf(s.slice(0, 3).toLowerCase()) + 1, d = { line, start: m.index, end: m.index + m[0].length, text: m[0] };
      if (g.word) Object.assign(d, { style: g.sy ? "two-digit year" : /^(?:may|june|july)$/i.test(g.wm) ? "any word" : g.wm.length > 4 ? "full month" : g.dot ? "short month with dot" : "short month", y: Number(g.wy || 2000 + Number(g.sy)), m: month(g.wm) });
      else if (g.day) Object.assign(d, { style: "day", y: Number(g.dy), m: month(g.dm) });
      else if (g.full) Object.assign(d, { style: "day", y: Number(m[0].slice(-4)), m: null });
      else if (g.iso) Object.assign(d, { style: "year first", y: Number(g.iy), m: Number(g.im) });
      else if (g.num) Object.assign(d, { style: "number", y: Number(g.ny), m: Number(g.nm) });
      else if (g.short) Object.assign(d, { style: "two-digit year", y: 2000 + Number(g.hy), m: Number(g.hm) });
      else if (g.season) Object.assign(d, { style: "season", y: Number(g.ey), m: null });
      else Object.assign(d, { style: "year", y: Number(m[0]), m: null });
      out.push(d);
    }
  });
  return out;
}

export function findRanges(lines, dates, now) {
  const out = [], used = new Set();
  dates.forEach((a, i) => {
    if (used.has(i)) return;
    const rest = lines[a.line].text.slice(a.end), b = dates[i + 1];
    const open = /^\s*(?:[-–—]|to\b|until\b|till\b)\s*(present|current(?:ly)?|now|today|ongoing|till date|to date|till now|date|continuing|running)\b/i.exec(rest);
    if (open) { out.push({ line: a.line, start: a.start, end: a.end + open[0].length, from: a, to: null }); return; }
    if (b && b.line === a.line && /^\s*(?:[-–—]|to|until|till)\s*$/i.test(lines[a.line].text.slice(a.end, b.start))) { used.add(i + 1); out.push({ line: a.line, start: a.start, end: b.end, from: a, to: b }); }
  });
  const nowN = now.getFullYear() * 12 + now.getMonth();
  for (const r of out) { r.a = r.from.y * 12 + (r.from.m || 1) - 1; r.b = r.to ? r.to.y * 12 + (r.to.m || 12) - 1 : nowN; }
  return out;
}

/* ---------- contact ---------- */

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, PHONE = /(?<![\w/])\(?\+?\(?\d[\d\s().-]{8,17}\d(?!\w)/g;
const WEB = /\b(?:https?:\/\/|www\.)[^\s<>()|,;]+|\b(?:linkedin\.com|github\.com|gitlab\.com|behance\.net|medium\.com|kaggle\.com|leetcode\.com)\/[^\s<>()|,;]+/gi;
const each = (lines, re, keep = () => true) => lines.flatMap((l, line) => [...l.text.matchAll(re)].filter(m => keep(m[0], l)).map(m => ({ line, start: m.index, end: m.index + m[0].length, text: m[0].replace(/[.,;:]+$/, "") })));

export const SPACED = /(?:^|\s)(?:\p{L} ){4,}\p{L}(?:\s|$)/u;
export function contact(lines, layout) {
  const emails = each(lines, EMAIL);
  const phones = each(lines, PHONE, (t, l) => { const n = t.replace(/\D/g, "").length; return n >= 10 && n <= 15 && !/(?:19|20)\d{2}\s*[-–.]\s*(?:19|20)\d{2}/.test(t) && !/\b(?:nid|passport|birth reg|isbn|issn|doi)\b/i.test(l.text); });
  const written = each(lines, WEB), clean = u => u.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/+$/, "").toLowerCase();
  const urls = new Map(written.map(w => [clean(w.text), /^https?:/i.test(w.text) ? w.text : "https://" + w.text]));
  for (const l of layout.links) if (/^https?:/i.test(l.url)) urls.set(clean(l.url), l.url);
  let name = null;
  for (const [i, l] of lines.entries()) {
    if (i > 7) break;
    const t = l.text.replace(/^name\s*:\s*/i, "").split(/ {2,}|\s[|•·]\s|\s+(?:e-?mail|mobile|phone|cell|tel|address)\b/i)[0].trim();
    if (i < 3 && SPACED.test(l.text) && !headingKind(l.text)) { name = { line: i, text: l.text }; break; } // this is what a reader really gets
    if (/^(?:curriculum vitae|cv|resume|résumé|bio-?data)$/i.test(t) || headingKind(t) || /[@\d]/.test(t)) continue;
    const words = unspace(t).split(/\s+/);
    if (words.length >= 2 && words.length <= 5 && t.length <= 42 && words.every(w => /^[\p{Lu}\p{Lo}(]/u.test(w) || /^(?:bin|binti|al|de|van|der|von|ibn|e|ur|ul)$/i.test(w))) { name = { line: i, text: unspace(t) }; break; }
  }
  return { name, emails, phones, written, urls: [...urls.values()].filter(u => { try { return Boolean(new URL(u)); } catch { return false; } }) };
}

/* ---------- wording ---------- */

const WEAK = /^(?:was |were |am |is |been )?(?:responsible for|responsibilities? (?:include[sd]?|were|was)|duties (?:include[sd]?|were)|tasked with|in charge of|involved in|participated in|worked (?:on|in|with|as|under|for)|helped(?: to| with)?|assisted (?:in|with)|exposure to|knowledge of|familiar with|did)\b/i;
const CLICHE = /\b(?:hard-?working|team player|go-getter|think(?:ing)? outside (?:of )?the box|results?-(?:driven|oriented)|detail-oriented|self-motivated|self-starter|highly motivated|motivated individual|dynamic individual|synergy|best of breed|quick learner|fast learner|people person|proven track record|excellent communication skills|good communication skills|work(?:s|ing)? well under pressure|jack of all trades|honest and sincere|punctual)\b/gi;
const PRONOUN = /(?<![\w'’./-])(?:I|I'm|I’m|I've|I’ve|my|My|me|myself)(?![\w./-]|['’]\w)/g;
const TYPOS = { acheive: "achieve", acheived: "achieved", acheivement: "achievement", acheivements: "achievements", accomodate: "accommodate", analitical: "analytical", bachelors: "bachelor's", buisness: "business", calender: "calendar", collaberate: "collaborate", collaberated: "collaborated",
  comittee: "committee", committment: "commitment", comunication: "communication", communcation: "communication", curiculum: "curriculum", definately: "definitely", developement: "development", devloped: "developed", devlopment: "development", enviroment: "environment", enviromental: "environmental", excelent: "excellent",
  experiance: "experience", experianced: "experienced", expierence: "experience", experince: "experience", grammer: "grammar", implimented: "implemented", implementated: "implemented", independant: "independent", independantly: "independently", intergrated: "integrated", knowlege: "knowledge", knowledgable: "knowledgeable", langauge: "language", langauges: "languages", liason: "liaison", libary: "library",
  maintainance: "maintenance", maintenence: "maintenance", managment: "management", mangement: "management", millenium: "millennium", neccessary: "necessary", occured: "occurred", occurence: "occurrence", oppurtunity: "opportunity", opportunites: "opportunities", orginization: "organization", performence: "performance", persue: "pursue", personel: "personnel", profesional: "professional", proffesional: "professional", proffessional: "professional",
  programing: "programming", recieve: "receive", recieved: "received", recomend: "recommend", recomended: "recommended", refered: "referred", relevent: "relevant", responsable: "responsible", responsibilites: "responsibilities", responsiblities: "responsibilities", responsibilty: "responsibility", reasearch: "research", seperate: "separate", sucessful: "successful", sucessfully: "successfully", successfull: "successful", succesful: "successful", succesfully: "successfully", suport: "support", techinical: "technical", technolgy: "technology", tecnical: "technical", thier: "their", untill: "until", usefull: "useful", wich: "which", writting: "writing", univercity: "university", univeristy: "university", unversity: "university", engeneer: "engineer", enginner: "engineer", enginering: "engineering", sofware: "software", softwere: "software" };
const CASING = { javascript: "JavaScript", typescript: "TypeScript", github: "GitHub", gitlab: "GitLab", linkedin: "LinkedIn", mysql: "MySQL", postgresql: "PostgreSQL", mongodb: "MongoDB", powerpoint: "PowerPoint", wordpress: "WordPress", autocad: "AutoCAD", latex: "LaTeX", youtube: "YouTube", pytorch: "PyTorch", tensorflow: "TensorFlow" };
const TITLES = /\b(?:Sr|Jr|Mgr|Asst|Assoc|Engr|Exec|Acct|Admin|Dir|Coord|Dev)\b\.?(?=[\s,|–-]|$)/g;
const FONTS_OK = /arial|calibri|carlito|times|helvetica|verdana|georgia|garamond|cambria|caladea|liberation|book antiqua|palatino|tahoma|trebuchet|aptos|open sans|roboto|lato|source sans|noto sans|segoe|century|inter\b|symbol|wingdings|nirmala|vrinda|kalpurush|solaiman/i;

/* ---------- all checks ---------- */

// Countries give different advice on photos, private details and references. "any" is for jobs elsewhere or when you don't know.
export const COUNTRIES = {
  BD: { name: "Bangladesh", rules: [
    ["Photo", "Many employers expect one formal photo, so we don't count it as a problem. Software still can't read it.", ["aiub", "nsu"]],
    ["Private details", "Leave out parents' names, marital status and religion. Date of birth and nationality can matter for some jobs.", ["star", "star21"]],
    ["References", "\"Available upon request\" is common. If you name people, give two, with office contact details.", ["aiub", "nsu"]]] },
  US: { name: "United States", rules: [
    ["Photo", "Don't include one.", ["harvard"]],
    ["Private details", "Leave out age and gender, and everything else that isn't about work.", ["harvard"]],
    ["References", "Leave them out, and leave out \"available upon request\" too.", ["davis", "harvard"]]] },
  UK: { name: "United Kingdom", rules: [
    ["Photo", "Don't include one.", ["kent"]],
    ["Private details", "Leave out age, date of birth, marital status and nationality.", ["ncs", "kent"]],
    ["References", "\"Available on request\" is fine. Leave out names and contact details.", ["ncs"]]] },
  any: { name: "Other country", rules: [
    ["Photo", "Rules differ. Include one only if the employer asks.", ["kent"]],
    ["Private details", "Leave them out unless the job post asks.", ["ncs", "kent"]],
    ["References", "Advice differs, so leaving them out is the safe choice.", ["davis", "ncs"]]] },
};
export function guessCountry(cv) { // only a first guess, from the phone number and address near the top
  const t = cv.lines.slice(0, 25).map(l => l.text).join("\n");
  return /\+?880[\s-]?1|\b01[3-9]\d{2}[\s-]?\d{6}\b|bangladesh|\bdhaka\b/i.test(t) ? "BD" : /\+44|\bunited kingdom\b|\bUK\b/.test(t) ? "UK" : /\+1[\s(.-]\(?\d{3}|\b[A-Z][a-z]+, [A-Z]{2}\b(?: \d{5})?/.test(t) ? "US" : "any";
}
const PRIVATE = { // which private details to point at
  any: "date of birth|d\\.?o\\.?b\\b\\.?|father(?:'|’)?s?(?:'|’)? name|mother(?:'|’)?s?(?:'|’)? name|marital status|religion|nationality|blood group|gender|sex|height|weight|age",
  BD: "father(?:'|’)?s?(?:'|’)? name|mother(?:'|’)?s?(?:'|’)? name|marital status|religion|blood group|gender|sex|height|weight" };
// A picture shaped and sized like a portrait, not a skill bar or a banner.
export const isPhoto = p => p.w >= 40 && p.w <= 230 && p.w / p.h > 0.55 && p.w / p.h < 1.3;

export function checkCv(cv, file = {}, now = new Date(), country = "any") {
  const { lines, layout } = cv, findings = [], good = [];
  const flag = (id, level, title, why, fix, sources = [], marks = []) => findings.push({ id, level, title, why, fix, sources, marks: marks.slice(0, 60) });
  const pass = (bad, text) => { if (!bad) good.push(text); };
  const text = lines.map(l => l.text).join("\n"), words = (text.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’.+#-]*/gu) || []).length;
  const partLines = p => lines.map((l, i) => i).filter(i => lines[i].part === p);
  const sections = findSections(lines), has = k => sections.some(s => s.kind === k), dates = findDates(lines), ranges = findRanges(lines, dates, now), who = contact(lines, layout);
  const inSection = (...k) => { const s = new Set(); for (const x of sections) if (k.includes(x.kind)) for (let i = x.line + 1; i < x.end; i++) s.add(i); return s; };
  const result = extra => ({ findings: sortFindings(findings), good, facts: { name: who.name?.text || null, email: who.emails[0]?.text || null, phone: who.phones[0]?.text || null, links: who.urls, sections: [...new Set(sections.map(s => s.kind))], words, pages: cv.pages, ...extra } });

  /* Can it be read at all? */
  const letters = text.match(/[\p{L}\p{M}]/gu) || [], empty = letters.length < 60, foreign = !empty && letters.filter(c => /[\p{Script=Latin}\p{Script=Inherited}]/u.test(c)).length < letters.length * 0.5;
  if (layout.scanned.length || empty) {
    flag("scan", "red", layout.scanned.length && !empty ? `Page ${layout.scanned.join(", ")} is a picture, not text` : "There is almost no text to read",
      "This looks like a scan or a picture of a CV. An ATS reads text, so it would see an empty page here.",
      "Export the CV again from the program you wrote it in, such as Word or Google Docs, as a normal PDF or DOCX. If you only have a scan, type it out again.", ["greenhouse", "utah"]);
    if (empty) return result();
  } else good.push("The text can be selected and read");

  const odd = [...text].filter(c => /[\ue000-\uf8ff\ufffd]/.test(c)).length;
  const oddMarks = [...each(lines, /[\ue000-\uf8ff\ufffd]+/g), ...layout.iconFont];
  if (odd > text.length * 0.05) flag("garbled", "red", "Some text turns into unreadable symbols", "The letters look fine on screen, but the file stores them in a way that other programs can't turn back into words.", "Save the CV again with a common font such as Arial or Calibri, then check it here again.", ["mcphs"], oddMarks);
  else if (oddMarks.length) flag("symbols", "amber", "Special symbols that may turn into odd characters", "These come from an icon or symbol font. A plain-text reader sees a strange character or nothing.", "Use plain words, such as \"Phone:\" and \"Email:\", and simple round bullets.", ["scu", "mcphs"], oddMarks);

  const spaced = lines.flatMap((l, i) => (SPACED.test(l.text) ? [whole(lines, i)] : []));
  if (spaced.length) flag("spaced", "red", "Letters with spaces between them", "\"E X P E R I E N C E\" looks stylish, but software sees ten single letters and not a word.", "Type the word normally. If you want the wide look, use Word's character spacing setting, not the space bar, and check the result here.", ["greenhouse", "buffalo"], spaced);

  /* Layout */
  const col = layout.columns;
  if (col?.mixed) flag("columns", "red", "Two columns get mixed together", "The file stores text from the left and right sides on the same lines, so a simple reader joins parts that don't belong together.", "Use one column, from top to bottom. Put skills and contact details in their own sections.", ["greenhouse", "mcphs"], lines.flatMap((l, i) => (l.wide ? [whole(lines, i)] : [])));
  else if (col) flag("columns", "amber", "Text is placed in two columns", "Our reader got the two sides in a sensible order, but others may read straight across the page. Greenhouse names columns as a cause of failed reading.", "One column is the safest choice, above all when you apply through an online form.", ["greenhouse", "utah"]);
  pass(col, "One column, read from top to bottom");
  if (cv.kind === "docx") {
    if (layout.tables) flag("tables", "red", count(layout.tables, "table") + " used for layout", "Readers may skip a table, or read its cells in an order that makes no sense.", "Move the text out of the table into normal lines. In Word: Table Layout, then Convert to Text.", ["greenhouse", "scu"], partLines("table").map(i => whole(lines, i)));
    pass(layout.tables, "No tables");
    if (layout.textboxes) flag("textbox", "red", count(layout.textboxes, "text box", "text boxes"), "Text boxes float above the page. Many readers skip them completely.", "Cut the text from each box and paste it into the normal page.", ["greenhouse", "mcphs"], partLines("textbox").map(i => whole(lines, i)));
    pass(layout.textboxes, "No text boxes");
    const edge = [...partLines("header"), ...partLines("footer")], onlyThere = [...who.emails, ...who.phones].filter(c => ["header", "footer"].includes(lines[c.line].part));
    if (onlyThere.length) flag("header", "red", "Contact details are in the page header or footer", "Many readers ignore headers and footers, so a recruiter could get your CV with no way to reach you.", "Move your name, phone and email to the first lines of the main page.", ["greenhouse", "scu"], edge.map(i => whole(lines, i)));
    else if (edge.length) flag("header", "amber", "Text in the page header or footer", "Many readers ignore headers and footers, so this text may be lost.", "Move anything important into the main page and leave the header and footer empty.", ["greenhouse", "scu"], edge.map(i => whole(lines, i)));
    pass(edge.length, "Nothing important is hidden in a header or footer");
    if (layout.tracked || layout.comments) flag("tracked", "red", "Tracked changes or comments are still in the file", "An employer who opens this file may see your deleted text and private notes.", "In Word: Review, then Accept All Changes, and delete all comments. Save a clean copy.");
    pass(layout.tracked || layout.comments, "No leftover comments or tracked changes");
    if (layout.hidden.length) flag("hidden", "red", "Hidden or white text", "White or hidden words are visible to an ATS and to anyone who selects the text. It looks like a trick to add keywords.", "Delete it. Put real skills where people can see them.", [], each(lines, new RegExp(layout.hidden.slice(0, 20).map(h => h.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g")));
  }
  const photo = (layout.pics || []).filter(isPhoto).sort((a, b) => b.w * b.h - a.w * a.h)[0], photoOk = country === "BD" && photo, pics = layout.pictures + layout.charts - (photoOk ? 1 : 0);
  if (photoOk) good.push("One photo, which many employers in Bangladesh expect");
  if (pics > 0 && photo && pics === 1 && !photoOk && country !== "any") flag("pictures", "amber", "A photo", country === "US" ? "Career centers in the US say to leave it out. Software can't read it either." : "A UK CV has no photo. Software can't read it either.", "Take the photo out.", country === "US" ? ["harvard", "greenhouse"] : ["kent", "greenhouse"]);
  else if (pics > 0) flag("pictures", "amber", `${count(pics, "picture, photo or chart", "pictures, photos or charts")} in the file`, "Words inside a picture can't be read, and skill bars or charts mean nothing to software. Pictures also make the file larger.", `Take pictures and skill bars out, and write the skill as words.${photoOk ? " Your photo can stay." : country === "any" ? " Rules on photos differ by country, so keep a photo only if the employer asks for one." : ""}`, ["greenhouse", "workday", "kent"]);
  if (layout.icons) flag("icons", "blue", count(layout.icons, "small icon"), "Icons for phone or email are pictures, so the label is lost.", "Replace each icon with a word, such as \"Phone:\".", ["buffalo", "mcphs"]);
  pass(pics > 0 || layout.icons || layout.iconFont.length, "No pictures, icons or skill bars");
  if (layout.pageNumbers) flag("pagenumbers", "blue", "Page numbers", "A page number can end up in the middle of your text when a reader joins the pages.", "Leave page numbers out.", ["buffalo", "mcphs"], partLines("footer").map(i => whole(lines, i)));
  if (file.size > 2.5e6) flag("size", "red", `The file is ${(file.size / 1e6).toFixed(1)} MB`, "Greenhouse can't read CVs above 2.5 MB. Large pictures are the usual reason.", "Remove or shrink pictures and save the file again.", ["greenhouse"]);
  else if (file.size) good.push(`Small file (${file.size < 1e6 ? Math.max(1, Math.round(file.size / 1e3)) + " KB" : (file.size / 1e6).toFixed(1) + " MB"})`);

  const main = m => Object.entries(m).sort((a, b) => b[1] - a[1])[0]?.[0], font = main(layout.fonts), size = Number(main(layout.sizes));
  if (font && !FONTS_OK.test(font)) flag("font", "blue", `Unusual font: ${font}`, "Common fonts exist on every computer and are the safest for software.", "Use Arial, Calibri or Times New Roman.", ["scu", "mcphs"]); else if (font) good.push(`Common font (${font})`);
  if (size && size < 10) flag("fontsize", "blue", `Small text: most of it is ${size} points`, "Small text is hard for a person to read.", "Use 10 to 12 points for normal text.", ["scu"]); else if (size) good.push("Readable text size");

  /* Contact */
  if (!who.emails.length) flag("email", "red", "No email address found", "A recruiter needs a way to reach you. If your email is visible to you, it may be inside a picture.", "Write your email as normal text in the first lines.", ["scu", "ncs"]); else good.push("Email found");
  if (!who.phones.length) flag("phone", "amber", "No phone number found", "Most application forms ask for one, and an ATS tries to fill it from your CV.", "Add your number with the country code, such as +880 for Bangladesh.", ["scu", "ncs"]); else good.push("Phone number found");
  const local = who.emails[0]?.text.split("@")[0] || "";
  if (/(?:cute|king|queen|prince|princess|angel|devil|killer|lover|love|hot|sexy|crazy|cool|boss|gamer|baby|rock|star|dark|ninja|swag|lonely|legend)/i.test(local.replace(/[\d._-]/g, "")) && !/(?:rocky|starr|loveless|kinga|hotch)/i.test(local) || (local.match(/\d/g) || []).length > 5)
    flag("emailname", "blue", "Your email name could look more professional", "A simple address based on your name is easier to trust and to type.", "Create a free address such as firstname.lastname@… for job applications.", ["irvine"], who.emails.slice(0, 1));
  const flat = text.toLowerCase().replace(/\s/g, ""), host = u => { try { return new URL(u).hostname.replace(/^www\./, "").toLowerCase(); } catch { return "."; } };
  const bare = layout.links.filter(l => /^https?:/i.test(l.url) && !flat.includes(host(l.url))), bareWords = each(lines.slice(0, 12), /\b(?:LinkedIn|GitHub|Portfolio|Website|Behance)\b(?!\.com|\s*:\s*\S*\.|\/)/gi).filter(m => !/\w\.\w{2,}\//.test(lines[m.line].text));
  if (bare.length || (bareWords.length && !who.written.length)) flag("barelinks", "amber", "Links that show only a word", "When only a word such as \"LinkedIn\" is visible, a plain-text reader gets that word and loses the address behind it.", "Write the full address, such as linkedin.com/in/your-name.", ["buffalo"], bareWords.length ? bareWords : cv.kind === "docx" ? bare.flatMap(b => { const i = b.text ? lines.findIndex(l => l.text.includes(b.text.trim())) : -1; return i < 0 ? [] : [{ line: i, start: lines[i].text.indexOf(b.text.trim()), end: lines[i].text.indexOf(b.text.trim()) + b.text.trim().length }]; }) : []);
  pass(bare.length || !who.written.length, "Web addresses are written out");

  if (foreign) {
    flag("language", "amber", "Most of this CV isn't in English", "Our checks for sections, dates and wording only know English, so we left them out here. The layout and contact checks still count.", "If the job post is in English, send a CV in English.");
    return result();
  }

  /* Sections */
  if (!has("experience") && !has("projects")) flag("noexperience", "amber", "No Experience or Projects section found", "Software sorts your CV by section names. Without this one, your work may land in the wrong place.", "Add the heading \"Experience\". If you are new to work, use \"Projects\" or \"Internship Experience\".", ["scu", "utah"]);
  if (!has("education")) flag("noeducation", "amber", "No Education section found", "Many forms ask for education, and an ATS looks for this heading.", "Add the heading \"Education\".", ["scu", "utah"]);
  if (!has("skills")) flag("noskills", "amber", "No Skills section found", "Recruiters often search by skill, so skills should be easy to find.", "Add the heading \"Skills\" and list the ones you really have.", ["scu", "utah"]);
  const looks = sections.filter(s => !s.inline).map(s => lines[s.line]), sig = l => [Math.round(l.size), l.bold, l.style === "heading", l.text === l.text.toUpperCase()].join(), sigs = looks.map(sig), common = sigs.find(s => sigs.filter(x => x === s).length >= 2);
  const usual = common && lines.filter(l => sig(l) === common).length <= looks.length + 4;
  const strange = lines.flatMap((l, i) => (!l.bullet && l.text.length < 45 && !headingKind(l.text) && !/[\d@]/.test(l.text) && (CREATIVE.test(l.text) || (i > 1 && usual && sig(l) === common && l.text.split(" ").length <= 4)) ? [whole(lines, i)] : []));
  if (strange.length) flag("headings", strange.some(m => CREATIVE.test(lines[m.line].text)) ? "amber" : "blue", "Unusual section names", "Software expects names such as \"Experience\" and \"Skills\". It may not know where to put a creative one.", "Rename them: Experience, Education, Skills, Projects, Certifications.", ["utah", "scu"], strange);
  else if ((has("experience") || has("projects")) && has("education") && has("skills")) good.push("Standard section names");

  /* Dates */
  const month = dates.filter(d => d.style !== "year" && d.style !== "day"), bad = month.filter(d => ["two-digit year", "year first", "season"].includes(d.style));
  if (bad.length) flag("datestyle", "amber", "Date styles that software may misread", "An ATS uses dates to work out how long you worked. Two-digit years, seasons and year-first dates are easy to get wrong.", "Use \"Jun 2023\" or \"06/2023\".", ["buffalo", "scu"], bad);
  const styles = {}; month.filter(d => d.style !== "any word" && !bad.includes(d)).forEach(d => (styles[d.style] ||= []).push(d));
  const byUse = Object.values(styles).sort((a, b) => b.length - a.length);
  if (byUse.length > 1) flag("datemix", styles.number ? "amber" : "blue", "Dates are written in different ways", `Your CV mixes styles such as "${byUse[0][0].text}" and "${byUse[1][0].text}".`, `Choose one style and use it everywhere, such as "${byUse[0][0].text}".`, ["scu", "buffalo"], byUse.slice(1).flat());
  pass(bad.length || byUse.length > 1 || month.length < 2, "One date style");
  const nowN = now.getFullYear() * 12 + now.getMonth(), backwards = ranges.filter(r => r.b < r.a), future = ranges.filter(r => r.a > nowN + 1);
  if (backwards.length || future.length) flag("dateerror", "amber", "Dates that can't be right", "A job seems to end before it starts, or to start in the future.", "Check these dates.", [], [...backwards, ...future]);
  const work = inSection("experience"), jobs = ranges.filter(r => work.has(r.line) && r.b >= r.a && !future.includes(r));
  if (jobs.length > 1) {
    const wrong = jobs.filter((r, i) => i && r.a > jobs[i - 1].a && r.b > jobs[i - 1].b);
    if (wrong.length >= jobs.length / 2) flag("order", "amber", "Oldest job comes first", "Recruiters and software expect your newest job at the top.", "Turn the order around: newest first.", ["utah", "davis"], jobs); else good.push("Newest job first");
    const sorted = [...jobs].sort((a, b) => a.a - b.a), gaps = []; let end = sorted[0].b, last = sorted[0];
    const other = ranges.filter(r => !jobs.includes(r));
    for (const r of sorted.slice(1)) {
      if (r.a - end > 7 && last.to?.m && r.from.m && !other.some(o => o.a <= end + 2 && o.b >= r.a - 2)) gaps.push([last, r, r.a - end - 1]);
      if (r.b > end) { end = r.b; last = r; }
    }
    if (gaps.length) flag("gap", "blue", `A gap of ${Math.max(...gaps.map(g => g[2]))} months between jobs`, "Gaps are normal, but expect a question about them.", "Keep the dates honest. If you studied, trained or freelanced in that time, add it.", ["openu", "ncs"], gaps.flatMap(g => [g[0], g[1]]));
  }

  /* Length and file name */
  if (cv.pages > 2) flag("length", "blue", `${cv.pages} pages long`, "One or two pages is the normal length. An academic CV can be longer.", "Cut old or less relevant details first.", ["kent", "utah"]); else if (cv.pages) good.push(count(cv.pages, "page") + " long");
  if (words < 150) flag("thin", "amber", `Very short: about ${words} words`, "There isn't much here for a recruiter or a search to find.", "Add bullet points about what you did and what came out of it.");
  if (file.name && (/\b(?:final|new|copy|updated?|latest|untitled|document|v\d|version)\b|\(\d+\)|^(?:cv|resume)[\W_]*\d*$/i.test(file.name.replace(/\.\w+$/, "").replace(/_/g, " ")))) flag("filename", "blue", "The file name could be clearer", `"${file.name}" doesn't show whose CV it is, or looks like a draft.`, `Use your name, such as ${(who.name?.text || "Your Name").replace(/\s+/g, "_").replace(/[^\p{L}\p{M}_-]/gu, "")}_CV.${cv.kind}.`, ["mcphs", "utah"]);

  /* Private details */
  const ids = each(lines, /\b(?:nid|national id(?:entity)?(?: card)?|passport|birth (?:certificate|registration)|driving licen[cs]e|ssn)\b[^\n]{0,20}?\d[\d -]{5,}\d/gi);
  if (ids.length) flag("idnumber", "red", "An ID or passport number is on your CV", "CVs get copied and forwarded. With this number, someone could pretend to be you.", "Delete it. Give it to an employer only after you accept a job.", [], ids);
  const personal = each(lines, new RegExp(`\\b(?:${PRIVATE[country] || PRIVATE.any})\\s*[:\\-–]\\s*[^\\n]{0,40}`, "gi"));
  if (personal.length) flag("personal", country === "US" || country === "UK" ? "amber" : "blue", "Private details you can leave out", ...(country === "BD"
    ? ["Parents' names, marital status and religion don't show that you can do the job. Newspaper career pages in Bangladesh say you don't need them.", "Remove them, unless the job post asks. Many government forms still do.", ["star", "star21"]]
    : country === "US" ? ["Career centers in the US say to leave out things like age and gender.", "Remove them.", ["harvard"]]
    : country === "UK" ? ["UK government advice is to leave out age, date of birth, marital status and nationality.", "Remove them.", ["ncs", "kent"]]
    : ["UK government advice is to leave out age, date of birth, marital status and nationality. Some countries and employers do expect them.", "Remove them for international jobs. For a local employer, keep only what the job post asks for.", ["ncs", "kent"]]), personal);
  const refs = each(lines, /references? (?:(?:will be |are |is )?(?:available|provided|furnished)) (?:up)?on request/gi), named = has("references") && sections.some(s => s.kind === "references" && s.end - s.line > 2);
  const line = refs.length > 0, refTitle = line ? "\"References available upon request\"" : "A references section", refMarks = line ? refs : sections.filter(s => s.kind === "references").map(s => whole(lines, s.line));
  if (country === "BD") { if (line || named) good.push("References, which are common in Bangladesh"); }
  else if (country === "UK") { if (named) flag("references", "blue", "References with names", "The UK's National Careers Service says to leave out the contact details of your references.", "Write \"References available on request\", and keep the names in a separate file.", ["ncs"], sections.filter(s => s.kind === "references").map(s => whole(lines, s.line))); }
  else if (line || has("references")) flag("references", "blue", refTitle, ...(country === "US"
    ? ["US universities say to leave out references, and this line too.", "Remove it. Keep names in a separate file until someone asks.", ["davis", "harvard"]]
    : ["Advice differs here. US universities say to leave references out. The UK's National Careers Service says this line is fine, as long as you leave out contact details.", "For US jobs, remove it. Elsewhere it's your choice, but keep names and phone numbers in a separate file until someone asks.", ["davis", "harvard", "ncs"]]), refMarks);

  /* Wording */
  const rest = inSection("skills", "languages", "interests", "references", "personal", "certifications", "education", "publications", "awards"), blocks = []; // every other bullet describes work
  lines.forEach((l, i) => { const b = blocks.at(-1); if (b && b.group === l.group && l.group) b.lines.push(i); else blocks.push({ group: l.group, bullet: l.bullet, lines: [i] }); });
  for (const b of blocks) b.text = b.lines.map(i => lines[i].text).join(" ").replace(/^• /, "");
  const points = blocks.filter(b => b.bullet && !rest.has(b.lines[0]) && b.text.split(" ").length > 2), marksOf = b => b.lines.map(i => whole(lines, i));
  const weak = points.flatMap(b => { const m = WEAK.exec(b.text); return m ? [{ line: b.lines[0], start: 2, end: 2 + m[0].length }] : []; });
  if (weak.length) flag("weak", "blue", count(weak.length, "point starts", "points start") + " weakly", "\"Responsible for\" says what your job was, not what you did.", "Start with what you did: Built, Led, Designed, Sold, Taught, Reduced.", ["bu", "csusm"], weak);
  if (points.length >= 4) {
    const full = points.filter(b => b.text.split(" ").length > 3 && !/, [A-Z]{2}$/.test(b.text)), plain = full.filter(b => !/\d|\b(?:two|three|four|five|six|seven|eight|nine|ten|dozens?|hundreds?|thousands?|half|double[d]?|tripled?)\b/i.test(b.text));
    if (full.length > 2 && plain.length > full.length * 0.7) flag("numbers", "blue", `${plain.length} of ${full.length} points have no number`, "Numbers show the size and result of your work.", "Add real ones where you can: how many users, how much time saved, how large a team, what budget. Never invent a number.", ["bu", "buffalo"], plain.slice(0, 5).flatMap(marksOf));
    else good.push("Results with numbers");
    const verbs = {}; for (const b of points) { const v = (/^\p{L}+/u.exec(b.text) || [""])[0].toLowerCase(); if (v.length > 2 && !["the", "and", "for", "with"].includes(v)) (verbs[v] ||= []).push(b); }
    const often = Object.entries(verbs).filter(([, b]) => b.length >= 3 && b.length > points.length * 0.25).sort((a, b) => b[1].length - a[1].length)[0];
    if (often) flag("repeat", "blue", `"${often[0][0].toUpperCase() + often[0].slice(1)}" starts ${often[1].length} points`, "The same first word again and again makes different work look the same.", "Use a more exact word for each point.", ["csusm"], often[1].map(b => ({ line: b.lines[0], start: 2, end: 2 + often[0].length })));
  } else if (has("experience") && points.length === 0) {
    const long = blocks.filter(b => !b.bullet && work.has(b.lines[0]) && b.text.split(" ").length > 30);
    if (long.length) flag("paragraphs", "blue", "Work is described in paragraphs", "Bullet points are faster to read.", "Split each paragraph into 2 to 5 short points.", ["utah"], long.flatMap(marksOf));
  }
  const longPoints = points.filter(b => b.text.split(/\s+/).length > 40);
  if (longPoints.length) flag("long", "blue", count(longPoints.length, "very long point"), "A point with over 40 words is hard to scan.", "Keep one idea in each point, in one or two lines.", ["utah"], longPoints.flatMap(marksOf));
  const pron = each(lines, PRONOUN, (t, l) => l.part !== "header" && !SPACED.test(l.text) && !CREATIVE.test(l.text) && !(t === "I" && /\b(?:Part|Phase|Level|Class|Grade|Engineer|Analyst|Officer|Calculus|Physics|Chemistry|Semester|Term|Division|World War|Type) I\b/.test(l.text))).filter(m => { const s = sections.filter(s => !s.inline && s.line < m.line).at(-1); return s?.kind !== "personal" && s?.kind !== "references"; });
  if (pron.length) flag("pronouns", "blue", "\"I\" and \"my\"", "A CV is about you already, so these words aren't needed.", "\"I built an app\" becomes \"Built an app\".", ["harvard", "csusm"], pron); else good.push("No \"I\" or \"my\"");
  const cliche = each(lines, CLICHE);
  if (cliche.length) flag("cliche", "blue", "Phrases everyone uses", "Anyone can write \"hard-working\". It gives no proof.", "Remove them, or replace each with an example that shows it.", [], cliche);
  const typos = each(lines, /[A-Za-z']+/g, t => Object.hasOwn(TYPOS, t.toLowerCase()) && !(/^bachelors$/i.test(t))).map(m => ({ ...m, to: TYPOS[m.text.toLowerCase()] }));
  const webby = m => /[@/.]/.test(lines[m.line].text[m.start - 1] || " ") || /[@/]|\.(?:com|io|net|org)/.test(lines[m.line].text.slice(m.end, m.end + 4));
  const casing = each(lines, /\b[A-Za-z]+\b/g, t => { const c = CASING[t.toLowerCase()]; return Object.hasOwn(CASING, t.toLowerCase()) && c !== t && t !== t.toUpperCase(); }).filter(m => !webby(m)).map(m => ({ ...m, to: CASING[m.text.toLowerCase()] }));
  if (typos.length || casing.length) { const list = [...new Map([...typos, ...casing].map(m => [m.text.toLowerCase(), `${m.text} → ${m.to}`])).values()]; flag("spelling", typos.length ? "amber" : "blue", count(list.length, "spelling mistake"), "Small mistakes look careless, and a search for the right word won't find a misspelled one.", `${list.slice(0, 8).join(", ")}. We only know common mistakes, so run a full spell check too.`, ["buffalo"], [...typos, ...casing]); }
  const titles = each(lines, TITLES, (t, l) => l.part !== "header").filter(m => work.has(m.line) && !lines[m.line].bullet);
  if (titles.length) flag("titles", "blue", "Shortened job titles", "Greenhouse names shortened titles as a problem, and a search for \"Senior\" may miss \"Sr.\"", "Write the full word: Senior, Junior, Manager, Assistant.", ["greenhouse", "buffalo"], titles);

  return result({ dates: dates.length });
}

const RANK = { red: 0, amber: 1, blue: 2 };
const sortFindings = f => f.sort((a, b) => RANK[a.level] - RANK[b.level]);
