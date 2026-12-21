import { useState } from "react";
import { SOURCES } from "../engine/sources.js";

const WORD = { opens: "Opens", broken: "Doesn't open", unsure: "Not sure", skipped: "Check it yourself" };
// The back of the page: what software picked up, links, and what is already good.
export function Facts({ live, cv, file, country }) {
  const f = live.facts, [links, setLinks] = useState(null), [busy, setBusy] = useState(false), [note, setNote] = useState("");
  const test = async () => {
    setBusy(true); setNote("");
    try { const r = await fetch("/api/links", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ urls: f.links.slice(0, 12) }) }), d = await r.json(); if (!d.links) throw 0; setLinks(new Map(d.links.map(l => [l.url, l]))); }
    catch { setNote("The link check didn't work. Try again in a minute."); }
    setBusy(false);
  };
  const report = () => [`CV Verdict report for ${file.name}`, `Rules used: ${country}`, live.score.none ? "No score: most of this CV isn't in English." : `Score: ${live.score.total} of 100`, "", ...live.findings.flatMap(x => [`${{ red: "FIX FIRST", amber: "RISKY", blue: "POLISH" }[x.level]}: ${x.title}`, `  Why: ${x.why}`, `  Fix: ${x.fix}`, ...x.sources.map(s => `  Source: ${SOURCES[s].org}, ${SOURCES[s].url}`), ""]), "Already good:", ...live.good.map(g => `  ${g}`)].join("\n");
  const copy = () => navigator.clipboard?.writeText(report()).then(() => setNote("Report copied."), () => setNote("Your browser blocked copying."));
  return <div className="msg facts"><h1>What software picks up</h1><p>Online forms are often filled from your CV. If something here is wrong or missing, a real ATS may miss it too.</p>
    <dl>{[["Name", f.name], ["Email", f.email], ["Phone", f.phone], ["Sections", f.sections.map(s => (s === "personal" ? "Contact or personal" : s[0].toUpperCase() + s.slice(1))).join(", ")], ["Words", f.words]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd className={v ? "" : "none"}>{v || "Not found"}</dd></div>)}</dl>
    {f.links.length > 0 && <div className="links">{f.links.slice(0, 4).map(u => { const r = links?.get(u); return <p key={u}><span>{u.replace(/^https?:\/\/(?:www\.)?/, "")}</span>{r && <b className={r.status} title={r.message}>{WORD[r.status]}</b>}</p>; })}{!links && <button type="button" className="cta line" disabled={busy} onClick={test}>{busy ? "Testing…" : `Test ${f.links.length > 1 ? `these ${Math.min(12, f.links.length)} links` : "this link"}`}</button>}<p className="tiny">Only the web addresses go to our server for this, never your CV.</p></div>}
    <details><summary>Already good ({live.good.length})</summary><ul>{live.good.map(g => <li key={g}>{g}</li>)}</ul></details>
    <div className="opts"><button type="button" className="cta" onClick={copy}>Copy the full report</button></div>{note && <p role="status">{note}</p>}</div>;
}
