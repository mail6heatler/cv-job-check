// Any other job page: robots.txt rules, job data inside the page, or its plain text.
import * as cheerio from "cheerio";
import { AGENT } from "./fetchPage.mjs";
import { toText, day, findDeadline, record, paste, CLOSED } from "./text.mjs";

// robots.txt: the longest matching rule for our name, or for "*", decides.
export function robotsAllow(txt, path) {
  const groups = []; let g = null, open = false;
  for (const raw of txt.split(/\r?\n/)) {
    const m = /^\s*(user-agent|allow|disallow)\s*:\s*(.*?)\s*$/i.exec(raw.replace(/#.*/, ""));
    if (!m) continue;
    const k = m[1].toLowerCase();
    if (k === "user-agent") { if (!open) groups.push(g = { names: [], rules: [] }); g.names.push(m[2].toLowerCase()); open = true; }
    else if (g) { open = false; if (m[2]) g.rules.push([k === "allow", m[2]]); }
  }
  const me = AGENT.split("/")[0].toLowerCase();
  const mine = groups.filter(x => x.names.includes(me));
  const rules = (mine.length ? mine : groups.filter(x => x.names.includes("*"))).flatMap(x => x.rules);
  let best = [-1, true];
  for (const [ok, p] of rules) {
    const re = new RegExp("^" + p.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*+/g, ".*").replace(/\$(?!$)/g, "\\$"));
    if (re.test(path) && (p.length > best[0] || (p.length === best[0] && ok))) best = [p.length, ok];
  }
  return best[1];
}

function jobPosting($) {
  let found = null;
  const walk = n => {
    if (found || !n || typeof n !== "object") return;
    if (Array.isArray(n)) return n.forEach(walk);
    if ([].concat(n["@type"] || []).some(t => /(^|\/)JobPosting$/.test(t))) { found = n; return; }
    Object.values(n).forEach(walk);
  };
  $('script[type="application/ld+json"]').each((_, el) => {
    const s = $(el).text().trim().replace(/^<!--|-->$/g, "");
    for (const t of [s, s.replace(/[\u0000-\u001f]+/g, " ")]) { try { walk(JSON.parse(t)); break; } catch { /* try the cleaned copy */ } }
  });
  return found;
}

const name = v => (typeof v === "string" ? v : v?.name);
function place(p) {
  const list = [].concat(p.jobLocation || []).map(l => { const a = l?.address; return typeof a === "string" ? a : [...new Set([a?.addressLocality, a?.addressRegion, name(a?.addressCountry)].filter(x => x && !/^(none|null|n\/a)$/i.test(x)))].join(", ") || l?.name; }).filter(Boolean);
  if (/TELECOMMUTE/i.test(p.jobLocationType || "")) {
    const from = [].concat(p.applicantLocationRequirements || []).map(name).filter(Boolean);
    list.push("Remote" + (from.length > 10 ? ` (from ${from.length} countries)` : from.length ? ` (${from.join(", ")})` : ""));
  }
  return [...new Set(list)].slice(0, 4).join("; ");
}
function pay(b) {
  if (!b) return null;
  if (typeof b !== "object") return b;
  const v = b.value ?? b, n = typeof v === "object" ? [v.minValue, v.maxValue].filter(x => Number(x) || /[1-9]/.test(x ?? "")).join(" to ") || (/[1-9]/.test(v.value ?? "") ? v.value : null) : v;
  return n ? [b.currency, n, v.unitText && `per ${String(v.unitText).toLowerCase()}`].filter(Boolean).join(" ") : null;
}

// What a visitor sees on the page, without menus and lists of other jobs.
function visible($) {
  $("script,style,noscript,nav,header,footer,aside,form,[role=navigation],[aria-hidden=true],[class*=related],[class*=similar],[class*=recommend]").remove();
  const box = ["[class*=job-desc],[id*=job-desc],[class*=jobDescription],[id*=jobDescription]", "main", "article", "body"];
  return s => toText(((s ? box.slice(1) : box).map(x => $(x).first()).find(e => e.text().trim().length > 400) || $("body")).html()).slice(0, 20000);
}
const near = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) <= 864e5;

export function fromHtml(html) {
  const $ = cheerio.load(html);
  const p = jobPosting($);
  if (p?.title || p?.description) {
    let d = String(p.description || "");
    if (!/<\w/.test(d) && /&lt;\w/.test(d)) d = cheerio.load(`<i>${d}</i>`)("i").first().text();
    const extra = ["qualifications", "experienceRequirements", "educationRequirements", "skills", "responsibilities"]
      .map(k => [k, [].concat(p[k] || []).map(x => (typeof x === "string" ? x : x?.description || x?.name)).filter(Boolean).join("<br>")])
      .filter(([, t]) => t && !d.includes(t.slice(0, 40))).map(([k, t]) => `<h3>${k.replace(/([A-Z])/g, " $1").toLowerCase()}</h3>${t}`).join("");
    const text = toText((/<(p|br|li|div|h\d)\b/i.test(d) ? d : d.replace(/\n/g, "<br>")) + extra);
    // The hidden data often leaves things out, so add every visible line that it doesn't have.
    const flat = s => s.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, "");
    const seen = visible($)(true), have = flat(text), lines = new Set(text.split("\n").map(flat));
    const more = seen.split("\n").filter(l => flat(l) && !lines.has(flat(l)) && !(l.length > 30 && have.includes(flat(l)))).join("\n");
    const where = place(p), zone = /\b(BD|Bangladesh)\b/i.test(where) ? "Asia/Dhaka" : undefined;
    const hidden = day(p.validThrough, zone), shown = findDeadline(seen);
    return record({ method: "Job data inside the page", title: p.title, company: name(p.hiringOrganization), location: where, type: [].concat(p.employmentType || []).join(", ").replace(/_/g, " ").toLowerCase(),
      salary: pay(p.baseSalary), posted: day(p.datePosted, zone), deadline: shown && (!hidden || near(shown, hidden)) ? shown : hidden,
      closed: CLOSED.test(seen), description: more ? `${text}\n\n## Also on the page\n\n${more}` : text });
  }
  const title = $('meta[property="og:title"]').attr("content") || $("h1").first().text() || $("title").text();
  const wall = `${$("title").text()} ${$("h1").first().text()}`;
  const text = visible($)(false);
  if (/just a moment|attention required|access denied|captcha|are you a (human|robot)|security check|verify you are/i.test(wall))
    return paste("refused", "This site asks visitors to prove they're human, so the tool stops there.");
  if (text.length < 400) return paste("empty", "The page loads its text with scripts, so the link shows almost nothing to read.");
  const r = record({ method: "Plain page text", title, company: $('meta[property="og:site_name"]').attr("content"), description: text, closed: CLOSED.test(text) });
  return { ...r, status: "partial" }; // no labelled job data, so the user should check it
}
