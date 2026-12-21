// Turns a job link, or pasted job text, into one tidy record.
import { fetchPage, checkUrl, PageError } from "./fetchPage.mjs";
import { tidy, record, paste, CLOSED } from "./text.mjs";
import { FEEDS, greenhouse, workday, fromWorkday } from "./feeds.mjs";
import { fromHtml, robotsAllow } from "./htmlPage.mjs";

const NO_BOTS = [[/(^|\.)linkedin\.com$|^lnkd\.in$/, "LinkedIn's rules don't allow automated reading."]];

export async function readLink(raw, get = fetchPage) {
  const link = /^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`;
  let site = null;
  try {
    const u = checkUrl(link); site = u.hostname.replace(/^www\./, "");
    const refuse = h => NO_BOTS.find(([re]) => re.test(h));
    if (refuse(u.hostname)) return { site, ...paste("site_rules", refuse(u.hostname)[1]) };
    const feed = FEEDS.find(f => f.host.test(u.hostname)), key = feed?.match(u);
    if (key) return { site, ...(await feed.read(key, get)) };

    const seen = new Map();
    const onHop = async hop => { // every address on the way, redirects included, has to allow us
      if (refuse(hop.hostname)) throw new PageError("site_rules", refuse(hop.hostname)[1]);
      if (!seen.has(hop.origin)) {
        const r = await get(`${hop.origin}/robots.txt`, { accept: "text/plain" }).catch(() => null);
        seen.set(hop.origin, r?.status === 200 && !/<html/i.test(r.text.slice(0, 500)) ? r.text : "");
      }
      if (!robotsAllow(seen.get(hop.origin), hop.pathname + hop.search)) throw new PageError("site_rules", "This site's robots.txt asks automated tools not to read this page.");
    };
    const wd = workday(u);
    if (wd) {
      const r = await get(wd, { accept: "application/json", onHop });
      if (r.status === 404) throw new PageError("gone", "This job isn't on the company's Workday site any more. It may be closed.");
      if (r.status === 200) { try { const d = JSON.parse(r.text); if (d.jobPostingInfo?.title) return { site, ...fromWorkday(d) }; } catch { /* fall through */ } }
      return { site, ...paste("empty", "Workday didn't share this job's details. It may be closed.") };
    }
    const page = await get(u.href, { onHop });
    if ([401, 403, 405, 429, 503, 999].includes(page.status)) return { site, ...paste("refused", `The site refused the request (error ${page.status}).`) };
    if (page.status === 404 || page.status === 410) return { site, status: "error", reason: "gone", message: "The page doesn't exist any more. The job may be closed." };
    if (page.status !== 200) return { site, ...paste("refused", `The site answered with error ${page.status}.`) };
    if (!/html/i.test(page.type)) return { site, ...paste("empty", "The link opens a file, not a web page.") };

    const id = u.searchParams.get("gh_jid"), token = /greenhouse\.io\/(?:embed\/job_board(?:\/js)?\?for=|v1\/boards\/)([\w-]+)/.exec(page.text)?.[1];
    if (/^\d+$/.test(id || "") && token) { try { return { site, ...(await greenhouse(token, id, get)) }; } catch { /* use the page itself */ } }
    return { site, ...fromHtml(page.text) };
  } catch (e) {
    if (!(e instanceof PageError)) throw e;
    if (["bad_link", "gone"].includes(e.code)) return { site, status: "error", reason: e.code, message: e.message };
    return { site, ...paste(e.code, e.message) };
  }
}

export function readText(raw) {
  const text = tidy(raw.slice(0, 30000)), first = text.split("\n")[0].replace(/^(## |- )/, "");
  const r = record({ method: "Pasted text", title: first.length < 120 ? first : null, description: text, closed: CLOSED.test(text) });
  return { site: null, ...r, status: "partial" };
}
