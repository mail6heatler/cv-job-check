// Job sites that publish an open feed: Greenhouse, Lever, Ashby, SmartRecruiters.
import * as cheerio from "cheerio";
import { PageError } from "./fetchPage.mjs";
import { toText, day, record } from "./text.mjs";

async function json(get, url) {
  const r = await get(url, { accept: "application/json", max: 25_000_000 }); // big companies list hundreds of jobs in one feed
  if (r.status === 404) throw new PageError("gone", "This job isn't on the company's board any more. It may be closed.");
  if (r.status !== 200) throw new PageError("refused", `The job feed answered with error ${r.status}.`);
  try { return JSON.parse(r.text); } catch { throw new PageError("refused", "The job feed sent something unreadable."); }
}
const seg = u => u.pathname.split("/").filter(Boolean).map(s => { try { return encodeURIComponent(decodeURIComponent(s)); } catch { return ""; } });

export async function greenhouse(token, id, get) {
  const j = await json(get, `https://boards-api.greenhouse.io/v1/boards/${token}/jobs/${id}`);
  return record({
    method: "Greenhouse open job feed", title: j.title, company: j.company_name || token, location: j.location?.name,
    posted: day(j.first_published || j.updated_at), deadline: day(j.application_deadline),
    description: toText(cheerio.load(`<i>${j.content || ""}</i>`)("i").first().text()), // the feed sends escaped HTML
  });
}

// Workday pages are empty until a script loads this data, so read what the page itself would load.
export function workday(u) {
  const m = /^([\w-]+)\.wd\d+\.myworkdayjobs\.com$/.exec(u.hostname), s = seg(u);
  if (/^[a-z]{2}(-[A-Z]{2})?$/.test(s[0] || "")) s.shift();
  if (!m || s[1] !== "job" || s.length < 3) return null;
  const end = s.findIndex((x, i) => i > 2 && x === "apply");
  return `${u.origin}/wday/cxs/${m[1]}/${s[0]}/job/${(end > 0 ? s.slice(2, end) : s.slice(2)).join("/")}`;
}
export function fromWorkday(d) {
  const j = d.jobPostingInfo || {};
  return record({ method: "Workday job data", title: j.title, company: d.hiringOrganization?.name, location: [j.location, ...(j.additionalLocations || [])].filter(Boolean).slice(0, 4).join("; "),
    type: [j.timeType, j.remoteType].filter(Boolean).join(", "), posted: day(j.startDate), deadline: day(j.endDate), description: toText(j.jobDescription) });
}

export const FEEDS = [
  { host: /^(boards|job-boards)\.greenhouse\.io$/, match(u) {
      const s = seg(u);
      if (s[1] === "jobs" && /^\d+$/.test(s[2])) return [s[0], s[2]];
      const t = u.searchParams.get("for"), id = u.searchParams.get("token");
      return t && /^\d+$/.test(id || "") ? [encodeURIComponent(t), id] : null;
    }, read: ([token, id], get) => greenhouse(token, id, get) },
  { host: /^jobs\.(eu\.)?lever\.co$/, match: u => { const s = seg(u); return /^[\w-]{36}$/.test(s[1] || "") ? [s[0], s[1], u.hostname.includes(".eu.") ? "api.eu" : "api"] : null; },
    async read([co, id, api], get) {
      const j = await json(get, `https://${api}.lever.co/v0/postings/${co}/${id}`);
      const c = j.categories || {}, pay = j.salaryRange;
      const lists = (j.lists || []).map(l => `<h3>${l.text}</h3><ul>${l.content}</ul>`).join("");
      return record({ method: "Lever open job feed", title: j.text, company: co, location: c.location, type: [c.commitment, j.workplaceType].filter(Boolean).join(", "),
        salary: pay ? `${pay.currency} ${pay.min} to ${pay.max} (${pay.interval})` : null, posted: day(j.createdAt),
        description: toText(`${j.description || ""}${lists}${j.additional || ""}`) });
    } },
  { host: /^jobs\.ashbyhq\.com$/, match: u => { const s = seg(u); return /^[\w-]{36}$/.test(s[1] || "") ? [s[0], s[1]] : null; },
    async read([org, id], get) {
      const all = await json(get, `https://api.ashbyhq.com/posting-api/job-board/${org}?includeCompensation=true`);
      const j = (all.jobs || []).find(x => x.id === id);
      if (!j) throw new PageError("gone", "This job isn't on the company's public board any more. It may be closed.");
      return record({ method: "Ashby open job feed", title: j.title, company: decodeURIComponent(org), location: j.location, type: [j.employmentType, j.workplaceType].filter(Boolean).join(", "),
        salary: j.compensation?.compensationTierSummary, posted: day(j.publishedAt), description: toText(j.descriptionHtml) });
    } },
  { host: /^(jobs|careers)\.smartrecruiters\.com$/, match: u => { const s = seg(u), id = /^(\d{9,})/.exec(s[1] || ""); return id ? [s[0], id[1]] : null; },
    async read([co, id], get) {
      const j = await json(get, `https://api.smartrecruiters.com/v1/companies/${co}/postings/${id}`);
      const l = j.location || {}, s = Object.values(j.jobAd?.sections || {}).filter(x => x?.text);
      return record({ method: "SmartRecruiters open job feed", title: j.name, company: j.company?.name || co, location: /\w/.test(l.fullLocation || "") ? l.fullLocation : [l.city, l.country?.toUpperCase()].filter(Boolean).join(", "),
        type: j.typeOfEmployment?.label, posted: day(j.releasedDate), description: toText(s.map(x => `<h3>${x.title || ""}</h3>${x.text}`).join("")) });
    } },
];
