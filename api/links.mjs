// Says whether the web links in a CV open. It gets only the addresses, never the CV.
import { fetchPage, checkUrl, PageError } from "../lib/fetchPage.mjs";

const ASK_PERSON = /(^|\.)(linkedin\.com|lnkd\.in|facebook\.com|instagram\.com|x\.com|twitter\.com)$/;

export async function checkLink(url, get = fetchPage) {
  const skip = { url, status: "skipped", message: "This site doesn't allow automatic checks. Open it yourself." };
  try {
    const stop = u => { if (ASK_PERSON.test(u.hostname)) throw new PageError("skip", ""); };
    stop(checkUrl(url));
    const r = await get(url, { accept: "*/*", max: 300_000, onHop: stop });
    if (r.status < 400) return { url, status: "opens" };
    if (r.status === 404 || r.status === 410) return { url, status: "broken", message: "The page doesn't exist." };
    return { url, status: "unsure", message: `The site answered with error ${r.status}. Open it yourself to be sure.` };
  } catch (e) {
    if (!(e instanceof PageError)) throw e;
    if (e.code === "skip") return skip;
    if (e.code === "too_big") return { url, status: "opens" };
    if (e.code === "timeout") return { url, status: "unsure", message: "The site was too slow to answer." };
    return { url, status: "broken", message: e.message };
  }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ message: "Use POST." });
  const urls = req.body?.urls;
  if (!Array.isArray(urls) || !urls.length || urls.length > 12 || urls.some(u => typeof u !== "string" || u.length > 500)) return res.status(400).json({ message: "Send 1 to 12 web addresses." });
  try { res.status(200).json({ links: await Promise.all([...new Set(urls)].map(u => checkLink(u))) }); }
  catch (e) { console.error("link check failed:", e); res.status(500).json({ message: "The link check failed on our side." }); }
}
