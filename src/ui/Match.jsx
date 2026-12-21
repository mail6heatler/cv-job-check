import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { daysLeft } from "../engine/jobs.js";
import { Icon, Ring, useCount } from "./parts.jsx";

export const nice = d => d && new Date(d + "T00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
export const left = d => { const n = daysLeft(d); return n == null ? "" : n < 0 ? "Closed" : n === 0 ? "Last day today" : n === 1 ? "1 day left" : `${n} days left`; };
const yrs = n => (n < 1 ? `${Math.max(1, Math.round(n * 12))} months` : `${Math.round(n * 2) / 2} years`);

export function MatchSide({ job, match }) {
  const j = job?.job, c = match?.count, pct = (n, all) => (all ? Math.round((100 * n) / all) : 0), hit = c ? pct(c.found, c.all) : 0, must = c ? pct(c.must - c.mustFound, c.all) : 0, shown = useCount(c?.found ?? 0, 0.9, 0);
  return <motion.section key="mside" className="side" aria-label="Match" initial={{ x: -60, opacity: 0 }} animate={{ x: 0, opacity: 1 }}>
    <Ring big={c ? Math.min(shown, c.all) : "–"} small={c ? `of ${c.all} skills found` : "No job yet"} label={c ? `${c.found} of ${c.all} skills found on your CV` : "No job yet"} parts={c ? [[hit, "var(--done)"], [must, "var(--red)"], [100 - hit - must, "var(--amber)"]] : []} />
    {j ? <dl className="job"><div className="ttl"><dt>Job</dt><dd>{j.title || "No title found"}</dd></div>{(j.company || j.location) && <div><dt>Company</dt><dd>{[j.company, j.location].filter(Boolean).join(", ").slice(0, 90)}</dd></div>}
      <div><dt>Deadline</dt><dd>{j.closed ? "This job looks closed" : j.deadline ? `${nice(j.deadline)}. ${left(j.deadline)}` : "Not shown"}</dd></div>
      {match?.years && <div><dt>Experience</dt><dd>Asks for {match.years.min}{match.years.max ? ` to ${match.years.max}` : "+"} years. {match.years.have == null ? "No job dates found on your CV." : `Your CV shows about ${yrs(match.years.have)}.`}</dd></div>}
      {match?.degree && <div><dt>Education</dt><dd>Asks for {/^[aeiou]|^HSC/i.test(match.degree.asked) ? "an" : "a"} {match.degree.asked}. {match.degree.have ? `Your CV shows ${/^HSC/.test(match.degree.have) ? "an" : "a"} ${match.degree.have}.` : "None found on your CV."}</dd></div>}</dl>
      : <p className="tip">Skills the job asks for light up green on your CV. Missing ones appear in a list.</p>}
  </motion.section>;
}

export function Match({ job, match, skill, setSkill, readJob, clear, saveJob, putSkill, canEdit, sample, busy }) {
  const [url, setUrl] = useState(""), [text, setText] = useState(""), [paste, setPaste] = useState(false), [saved, setSaved] = useState(null), [all, setAll] = useState(false);
  const j = job?.job, cur = match?.skills.find(s => s.name === skill);
  const go = async (e, body) => { e.preventDefault(); const r = await readJob(body); if (!r.job && r.status === "paste") setPaste(true); };
  if (!j) return <div className="msg form"><h1>Match your CV to a job</h1>
    {job && <p className="err" role="alert">{job.message} {job.status === "paste" ? "Open the job yourself, copy its text and paste it below." : ""}</p>}
    {!paste ? <form onSubmit={e => go(e, { url })}><label htmlFor="joburl">Job link</label><input id="joburl" type="text" inputMode="url" autoComplete="off" placeholder="https://" value={url} onChange={e => setUrl(e.target.value)} required /><div className="opts"><button className="cta" disabled={Boolean(busy)}>{busy ? "Reading…" : "Read the job"}</button><button type="button" className="cta line" onClick={() => setPaste(true)}>Paste the text instead</button></div></form>
      : <form onSubmit={e => go(e, { text })}><label htmlFor="jobtext">Job text</label><textarea id="jobtext" value={text} onChange={e => setText(e.target.value)} minLength={41} required placeholder="Paste the whole job post here" /><div className="opts"><button className="cta" disabled={Boolean(busy)}>{busy ? "Reading…" : "Read the job"}</button><button type="button" className="cta line" onClick={() => setPaste(false)}>Use a link</button></div></form>}
    <p className="tiny">The link goes to our server, which reads the job page. The comparison with your CV happens here in your browser. LinkedIn, Indeed and Bdjobs.com don't allow automatic reading, so paste their text.</p></div>;

  const no = match?.skills.filter(s => !s.marks.length) || [], yes = match?.skills.filter(s => s.marks.length) || [], cap = all ? 99 : 14;
  const chip = s => <motion.button layout key={s.name} type="button" className={`chip ${s.marks.length ? "yes" : s.need === "must" ? "no" : "maybe"}`} aria-pressed={skill === s.name} onClick={() => setSkill(skill === s.name ? null : s.name)}>{s.name}</motion.button>;
  return <><div className="msg match">
    {sample && <p className="note">This is the sample CV. Open your own to see your match.</p>}
    {!match?.skills.length ? <><h1>No known skills in this post</h1><p>We read the post but found no skill names that we know. Compare it with your CV by hand.</p></> : <>
      <AnimatePresence mode="popLayout" initial={false}>{cur ? <motion.div key={cur.name} className={"spot " + (cur.marks.length ? "yes" : "no")} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
        <h1>{cur.name}</h1><p>The job says: "{cur.quote}"</p>
        {cur.marks.length ? <p><b>On your CV {cur.marks.length === 1 ? "once" : `${cur.marks.length} times`}.</b></p> : <><p><b>Not found on your CV.</b> Do you really have this skill?</p>{canEdit && <div className="opts"><button type="button" className="cta" onClick={() => putSkill(cur.name)}><Icon name="plus" />Yes, add it to my Skills</button></div>}</>}</motion.div>
        : <motion.div key="sum" className="spot" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><h1>{no.length ? `${no.length} missing from your CV` : "Every skill is on your CV"}</h1><p>{no.length ? "Tap one to see where the job asks for it. Add only what is true." : "Tap one to see where it is."}</p></motion.div>}</AnimatePresence>
      {no.length > 0 && <div><h2>Missing</h2><div className="chips">{no.slice(0, cap).map(chip)}</div></div>}
      {yes.length > 0 && <div><h2>On your CV</h2><div className="chips">{yes.slice(0, cap).map(chip)}</div></div>}
      {(no.length > 14 || yes.length > 14) && <button type="button" className="how" onClick={() => setAll(!all)}>{all ? "Show fewer" : "Show all"}</button>}
      {!cur && no.some(s => s.need !== "must") && <p className="tiny">Pink: listed as a requirement. Yellow: only mentioned, or nice to have.</p>}</>}
  </div><div className="foot"><button type="button" className="sq wide" onClick={clear}><Icon name="left" />Other job</button><button type="button" className="cta" disabled={saved === job} onClick={() => { saveJob(); setSaved(job); }}>{saved === job ? "Saved" : "Save to My jobs"}</button></div>
  <p className="made">We only look for words. A match doesn't promise an interview.</p></>;
}
