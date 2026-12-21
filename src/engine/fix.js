// The score, and what the tool can change by itself. No screen code here, so it can be tested alone.
import { checkCv, headFor, headingKind } from "./checks.js";
import * as E from "./edit.js";

/* ---------- score ---------- */

export const COST = { red: 15, amber: 6, blue: 2 };
export const GROUPS = [
  { key: "read", name: "Software can read it", short: "Readable", max: 40, ids: "scan garbled symbols spaced columns tables textbox header tracked hidden pictures icons pagenumbers size font fontsize language" },
  { key: "parts", name: "Clear sections", short: "Sections", max: 20, ids: "noexperience noeducation noskills headings order length thin filename references personal idnumber" },
  { key: "dates", name: "Contact and dates", short: "Dates", max: 20, ids: "email phone emailname barelinks datestyle datemix dateerror gap" },
  { key: "words", name: "Strong wording", short: "Wording", max: 20, ids: "weak numbers repeat paragraphs long pronouns cliche spelling titles" },
].map(g => ({ ...g, ids: g.ids.split(" ") }));

export function scoreOf(findings) {
  const lost = { red: 0, amber: 0, blue: 0 }, unreadable = findings.some(f => f.id === "scan" && /almost no text/.test(f.title)), none = findings.some(f => f.id === "language"); // most checks were left out, so a number would mislead
  const groups = GROUPS.map(g => {
    let left = unreadable ? 0 : g.max;
    for (const f of findings) if (g.ids.includes(f.id)) { const cut = Math.min(left, COST[f.level]); left -= cut; lost[f.level] += cut; }
    return { key: g.key, name: g.name, short: g.short, max: g.max, got: left };
  });
  if (unreadable) lost.red = 100;
  return { none, total: groups.reduce((n, g) => n + g.got, 0), groups, lost };
}

const RANK = { red: 0, amber: 1, blue: 2 }, FIRST = ["tables", "columns", "textbox", "headings"];
export function analyse(cv, file, country, now) {
  const r = checkCv(cv, file, now, country), place = f => (FIRST.includes(f.id) ? 0 : 1);
  r.findings.sort((a, b) => RANK[a.level] - RANK[b.level] || place(a) - place(b));
  const score = scoreOf(r.findings);
  for (const f of r.findings) f.gain = scoreOf(r.findings.filter(x => x !== f)).total - score.total;
  return { ...r, score };
}

/* ---------- fixes ---------- */

const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SEASON = { spring: ["Mar", "Apr", "May"], summer: ["Jun", "Jul", "Aug"], fall: ["Sep", "Oct", "Nov"], autumn: ["Sep", "Oct", "Nov"], winter: ["Dec", "Jan", "Feb"] };
export function readDate(t) { // "06/22", "2022-06", "June '22" → [month, year]
  const y4 = /(?:19|20)\d{2}/.exec(t)?.[0], name = M.findIndex(m => new RegExp("\\b" + m, "i").test(t));
  const y = y4 || "20" + (/['’](\d{2})/.exec(t)?.[1] || /\/(\d{2})$/.exec(t)?.[1]);
  const m = name >= 0 ? name : Number((y4 ? t.replace(y4, "") : t.replace(/\/\d{2}$/, "")).replace(/\D/g, "")) - 1;
  return m >= 0 && m < 12 && /^\d{4}$/.test(y) ? [m, y] : null;
}
const like = sample => (/^\d/.test(sample) ? (m, y) => String(m + 1).padStart(2, "0") + "/" + y : /^\p{L}{3}\./u.test(sample) ? (m, y) => M[m] + (m === 4 ? " " : ". ") + y : /^\p{L}{4,}/u.test(sample) && !/^sept\b/i.test(sample) ? (m, y) => FULL[m] + " " + y : (m, y) => M[m] + " " + y);

const WORDS = { Sr: "Senior", Jr: "Junior", Mgr: "Manager", Asst: "Assistant", Assoc: "Associate", Engr: "Engineer", Exec: "Executive", Acct: "Account", Admin: "Administrator", Dir: "Director", Coord: "Coordinator", Dev: "Developer" };
const PAST = { leading: "Led", building: "Built", writing: "Wrote", making: "Made", running: "Ran", teaching: "Taught", selling: "Sold", keeping: "Kept", dealing: "Dealt", overseeing: "Oversaw", buying: "Bought", giving: "Gave", taking: "Took", meeting: "Met", doing: "Did", setting: "Set", bringing: "Brought", finding: "Found", holding: "Held", driving: "Drove", growing: "Grew", drawing: "Drew", speaking: "Spoke", putting: "Put", sending: "Sent", spending: "Spent", winning: "Won" };
const past = w => { const s = w.toLowerCase(); return PAST[s] || (s2 => s2[0].toUpperCase() + s2.slice(1))(/[^aeiou]ying$/.test(s) ? s.slice(0, -4) + "ied" : s.slice(0, -3) + "ed"); };
const PEOPLE = /^(?:the |a |an |my |our |other |new )?(?:\w+ )?(?:manager|managers|team|teams|director|supervisor|boss|clients?|customers?|students?|staff|colleagues?|teachers?|patients?|users?|people|members?)\b/i;
const title = s => s.toLowerCase().replace(/(^|[\s-])\p{L}/gu, c => c.toUpperCase());
// "T A N V I R  A H M E D" → "Tanvir Ahmed". The wider gap between words comes from the file or the page. Null if there is none to go by.
export function unspace(l) {
  const size = c => (c.a != null ? c.b - c.a : c.gap || 1), gaps = l.src.filter(c => c.c === " ").map(size).sort((a, b) => a - b), usual = gaps[Math.floor(gaps.length * 0.3)] || 1;
  const words = l.src.map(c => (c.c === " " ? (size(c) > usual * 1.5 ? "\u0001" : " ") : c.c)).join("").split("\u0001").map(w => (/^(?:\S )+\S$/.test(w.trim()) ? w.trim().replace(/ /g, "") : w.trim()));
  return words.length === 1 && words[0].length > 9 && !headingKind(l.text) ? null : title(words.join(" "));
}

// { safe: true, label, run }     the tool can do it alone and nothing you said changes
// { ask, options: [{label,run}] } only you know the true answer
// { edit: true }                  click the text and type
// null                            only advice: it can't be fixed with a click
// Every run(cv) gets a fresh, editable reading of the Word file.
export function planFor(f, cv, country) {
  const m = f.marks[0], at = m && cv.lines[m.line].text.slice(m.start, m.end), safe = (label, run) => ({ safe: true, label, run });
  switch (f.id) {
    case "tables": case "columns": case "textbox": return safe("Move it all into one column", E.oneColumn);
    case "spaced": { const to = f.marks.map(k => unspace(cv.lines[k.line])); return to.every(Boolean) ? safe("Close the gaps", c => f.marks.forEach((k, i) => E.setLine(c, c.lines[k.line], to[i]))) : { edit: true, line: f.marks[to.indexOf(null)].line }; }
    case "pictures": return safe(f.title === "A photo" ? "Take the photo out" : country === "BD" ? "Take them out, keep the photo" : "Take pictures out", c => E.noPictures(c, country === "BD"));
    case "icons": return safe("Take icons out", E.noIcons);
    case "font": return safe("Switch to Arial", c => E.setFont(c, "Arial"));
    case "fontsize": return safe("Set small text to 10.5 points", c => E.minSize(c, 21));
    case "tracked": return safe("Accept changes, delete comments", E.acceptChanges);
    case "hidden": return safe("Delete hidden text", E.noHidden);
    case "header": return safe("Move it into the page", c => E.moveEdges(c));
    case "pagenumbers": return safe("Remove page numbers", E.noPageNumbers);
    case "headings": {
      const to = f.marks.map(k => headFor(cv.lines[k.line].text));
      if (to.every(Boolean)) return safe(`Rename to ${[...new Set(to)].join(" and ")}`, c => f.marks.forEach((k, i) => E.setLine(c, c.lines[k.line], to[i])));
      return { ask: `What is "${at}" about?`, options: ["Experience", "Education", "Skills", "Projects", "Activities"].filter(t => t !== at).map(t => ({ label: t, run: c => E.setLine(c, c.lines[m.line], t) })) };
    }
    case "noexperience": case "noskills": case "noeducation": {
      const want = { noexperience: "Experience", noskills: "Skills", noeducation: "Education" }[f.id], i = cv.lines.findIndex(l => (l.style === "heading" || l.bold) && l.text.length < 45 && headFor(l.text) === want);
      return i < 0 ? null : safe(`Rename "${cv.lines[i].text}" to ${want}`, c => E.setLine(c, c.lines[i], want));
    }
    case "datestyle": {
      const season = /^(spring|summer|fall|autumn|winter)\s+(\d{4})/i.exec(at);
      if (season) return { ask: `Which month in ${at.toLowerCase()}?`, options: SEASON[season[1].toLowerCase()].map(x => ({ label: `${x} ${season[2]}`, run: c => E.swap(c, m, `${x} ${season[2]}`) })) };
      const d = f.marks.map(k => readDate(cv.lines[k.line].text.slice(k.start, k.end)));
      if (d.every(Boolean)) return safe(f.marks.length > 1 ? `Rewrite ${f.marks.length} dates` : `Write it as ${M[d[0][0]]} ${d[0][1]}`, c => E.swapAll(c, f.marks, (k, t) => { const [a, b] = readDate(t); return `${M[a]} ${b}`; }));
      return d[0] ? { ask: `Write "${at}" as:`, options: [{ label: `${M[d[0][0]]} ${d[0][1]}`, run: c => E.swap(c, m, `${M[d[0][0]]} ${d[0][1]}`) }] } : { edit: true };
    }
    case "datemix": { const shape = like(/such as "([^"]+)"\.$/.exec(f.fix)?.[1] || ""); return f.marks.every(k => readDate(cv.lines[k.line].text.slice(k.start, k.end))) ? safe("Use one date style", c => E.swapAll(c, f.marks, (k, t) => shape(...readDate(t)))) : { edit: true }; }
    case "spelling": return safe(f.marks.length > 1 ? `Correct ${f.marks.length} words` : `Change to "${f.marks[0].to}"`, c => E.swapAll(c, f.marks, (k, t) => (t === t.toUpperCase() ? k.to.toUpperCase() : t[0] === t[0].toUpperCase() ? k.to[0].toUpperCase() + k.to.slice(1) : k.to)));
    case "titles": return safe("Write titles in full", c => E.swapAll(c, f.marks, (k, t) => WORDS[t.replace(".", "")] || t));
    case "pronouns": {
      const l = cv.lines[m.line].text, start = /^(?:• )?I (?!am\b|was\b|have\b|had\b|want\b|will\b)/.test(l) && m.start <= 2;
      return start ? { ask: "The sentence works without it.", options: [{ label: `Remove "I"`, run: c => E.swap(c, m, "") }] } : { edit: true };
    }
    case "weak": case "repeat": {
      const k = f.id === "repeat" ? f.marks.at(-1) : m, l = cv.lines[k.line].text, was = l.slice(k.start, k.end), rest = l.slice(k.end).trim();
      const doing = f.id === "weak" && /^(?!during|spring|morning|training|marketing|banking|engineering|accounting|advertising|branding|packaging|nothing|everything)(\p{L}{2,}ing) (?!and\b|of\b)/iu.exec(rest); // "Responsible for preparing vouchers" says "Prepared vouchers"
      if (doing) { const end = l.indexOf(doing[1], k.end) + doing[1].length, to = past(doing[1]); return { mark: k, ask: "Say it directly:", options: [{ label: to, run: c => E.swap(c, { ...k, end }, to) }] }; }
      const used = new Set(cv.lines.filter(x => x.bullet).map(x => x.text.slice(2).split(" ")[0]));
      const pool = /help|assist/i.test(was) && PEOPLE.test(rest) ? ["Supported"] : /help|assist|involved|particip/i.test(was) ? ["Supported", "Contributed to", "Coordinated", "Prepared", "Organized"] : /work/i.test(was) ? ["Produced", "Planned", "Wrote", "Managed", "Created", "Delivered"] : ["Led", "Managed", "Created", "Delivered", "Planned", "Improved", "Handled"];
      const free = pool.filter(v => !used.has(v.split(" ")[0]));
      return { mark: k, ask: `Which is true? "… ${rest.split(" ").slice(0, 4).join(" ")}"`, options: (free.length ? free : pool).slice(0, 4).map(v => ({ label: v, run: c => E.swap(c, k, v) })) };
    }
    case "cliche": return { ask: "The line works without it.", options: [{ label: `Remove "${at}"`, run: c => { E.cutPhrase(c, m); E.dropEmpty(c, [m]); } }] };
    case "references": return /request/i.test(at || "") ? { ask: country === "US" ? "Remove the line?" : "Applying in the US? Remove it. In the UK it's fine.", options: [{ label: "Remove the line", run: c => { E.swap(c, m, ""); E.dropEmpty(c, [m]); } }] } : m ? { edit: true } : null;
    case "personal": case "idnumber": return { ask: "Remove it here?", options: [{ label: f.marks.length > 1 ? "Only this line" : "Remove it", run: c => { E.swap(c, m, ""); E.dropEmpty(c, [m]); } }, ...(f.marks.length > 1 ? [{ label: `All ${f.marks.length} lines`, run: c => { E.swapAll(c, f.marks, () => ""); E.dropEmpty(c, f.marks); } }] : [])] };
    default: return m ? { edit: true } : null;
  }
}
