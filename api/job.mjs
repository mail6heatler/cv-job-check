import { readLink, readText } from "../lib/readJob.mjs";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const started = Date.now();
  try {
    const { url, text } = req.method === "POST" ? req.body || {} : req.query;
    if (typeof text === "string" && text.trim().length > 40) return res.status(200).json(readText(text));
    if (typeof url !== "string" || !url.trim() || url.length > 2000)
      return res.status(400).json({ status: "error", reason: "bad_link", message: "Add a job link, or paste the job text." });
    const result = await readLink(url);
    res.status(200).json({ ...result, ms: Date.now() - started });
  } catch (e) {
    console.error("job reader failed:", e);
    res.status(500).json({ status: "error", reason: "bug", message: "The tool itself failed on this link. That's a bug to fix, not a problem with the site." });
  }
}
