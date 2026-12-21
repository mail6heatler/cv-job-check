import { useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { STATUS, calendar, daysLeft, googleLink, newJob, parse, today } from "../engine/jobs.js";
import { save } from "./print.js";
import { Icon } from "./parts.jsx";
import { left, nice } from "./Match.jsx";

const urgent = j => { const n = daysLeft(j.deadline); return j.status !== "Saved" || n == null ? "" : n < 0 ? "past" : n <= 2 ? "red" : n <= 7 ? "amber" : "blue"; };
const soonest = (a, b) => (a.deadline || "9999").localeCompare(b.deadline || "9999") || b.added.localeCompare(a.added);

export function Board({ jobs, setJobs, say, toMatch }) {
  const [openId, setOpen] = useState(null), [adding, setAdding] = useState(false), [col, setCol] = useState("Saved"), [over, setOver] = useState(null), [sure, setSure] = useState(false), dragged = useRef(false), drop = useRef();
  const cur = jobs.find(j => j.id === openId), put = (id, ch) => setJobs(l => l.map(j => (j.id === id ? { ...j, ...ch } : j)));
  const under = p => [...document.querySelectorAll("[data-col]")].find(e => { const r = e.getBoundingClientRect(); return r.width && p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom; })?.dataset.col;
  const next = jobs.filter(j => j.status === "Saved" && daysLeft(j.deadline) >= 0 && j.deadline).sort(soonest)[0];
  const restore = async f => { const list = f && parse(await f.text()); if (!list?.length) { say("That isn't a CV Verdict backup"); return; } const have = new Set(jobs.map(j => j.id)), fresh = list.filter(j => !have.has(j.id)); setJobs([...fresh, ...jobs]); say(`${fresh.length} ${fresh.length === 1 ? "job" : "jobs"} added from the backup`); };
  const add = e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); if (d.url && !/^https?:/i.test(d.url)) d.url = "https://" + d.url; setJobs([newJob(d), ...jobs]); setAdding(false); setCol("Saved"); };
  const mine = s => jobs.filter(j => j.status === s).sort(soonest);

  return <main className="jobs"><div className="jhead"><h1>{next ? <>Next deadline: {left(next.deadline).toLowerCase()}</> : jobs.length ? "No deadline coming up" : "Keep every application in one place"}</h1><p>{next ? `${next.title}${next.company ? `, ${next.company}` : ""}` : jobs.length ? "Add a deadline to a job to see it here." : "Save jobs with their deadline, then move them along as you apply."}</p>
      <div className="opts"><button type="button" className="cta" onClick={() => setAdding(true)}><Icon name="plus" />Add a job</button><button type="button" className="cta line" onClick={toMatch}>Read one from a link</button></div></div>
    <div className="pickcol" role="tablist" aria-label="Status">{STATUS.map(s => <button key={s} role="tab" type="button" aria-selected={col === s} onClick={() => setCol(s)}>{s} {mine(s).length || ""}</button>)}</div>
    <LayoutGroup><div className="cols">{STATUS.map(s => <section key={s} data-col={s} data-show={col === s} className={over === s ? "over" : ""} aria-label={s}><h2>{s}<b>{mine(s).length || ""}</b></h2><div className="stack">
      {mine(s).map(j => <motion.article layout layoutId={j.id} key={j.id} className="card" drag dragSnapToOrigin dragElastic={1} dragMomentum={false} whileDrag={{ scale: 1.04, rotate: 2, zIndex: 9 }} onDragStart={() => { dragged.current = true; }} onDrag={(e, i) => setOver(under({ x: i.point.x - scrollX, y: i.point.y - scrollY }) || null)} onDragEnd={(e, i) => { const to = under({ x: i.point.x - scrollX, y: i.point.y - scrollY }); setOver(null); if (to && to !== j.status) put(j.id, { status: to }); setTimeout(() => { dragged.current = false; }, 60); }}>
        <button type="button" onClick={() => { if (!dragged.current) { setOpen(j.id); setSure(false); } }}><b>{j.title}</b>{j.company && <span>{j.company}</span>}{j.deadline && s !== "Closed" && <em className={urgent(j)}>{s === "Saved" ? left(j.deadline) : nice(j.deadline)}</em>}{j.match && <small>{j.match}</small>}</button></motion.article>)}
      {!mine(s).length && <p className="none">{{ Saved: "Jobs you want to apply for", Applied: "Drag a job here once you apply", Interview: "Good news goes here", Closed: "Finished, whatever the answer" }[s]}</p>}</div></section>)}</div></LayoutGroup>
    <p className="keep">Your list is kept only in this browser. If you clear its data, the list is gone, so keep a backup. <button type="button" onClick={() => save(new Blob([JSON.stringify({ app: "CV Verdict", saved: today(), jobs }, null, 2)], { type: "application/json" }), `cv-verdict-jobs-${today()}.json`)} disabled={!jobs.length}>Save a backup</button> <button type="button" onClick={() => drop.current.click()}>Load a backup</button><input ref={drop} type="file" accept=".json,application/json" hidden aria-label="Load a backup" onChange={e => { const f = e.target.files[0]; e.target.value = ""; restore(f); }} /></p>

    <AnimatePresence>{(cur || adding) && <motion.div key="veil" className="veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={e => { if (e.target === e.currentTarget) { setOpen(null); setAdding(false); } }}>
      <motion.div className="sheet" role="dialog" aria-modal="true" aria-label={adding ? "Add a job" : cur?.title} initial={{ y: 60, scale: 0.96 }} animate={{ y: 0, scale: 1 }} exit={{ y: 40 }} onKeyDown={e => { if (e.key === "Escape") { setOpen(null); setAdding(false); } }}>
        <button type="button" className="sq x" aria-label="Close" autoFocus={!adding} onClick={() => { setOpen(null); setAdding(false); }}><Icon name="close" /></button>
        {adding ? <form onSubmit={add}><h1>Add a job</h1><label>Job title<input name="title" id="jtitle" required maxLength={200} autoFocus /></label><label>Company<input name="company" id="jcompany" maxLength={200} /></label><div className="two"><label>Deadline<input name="deadline" id="jdeadline" type="date" /></label><label>Link<input name="url" id="jurl" inputMode="url" placeholder="https://" /></label></div><div className="opts"><button className="cta">Add it</button></div></form>
        : cur && <><h1>{cur.title}</h1><p>{[cur.company, cur.location].filter(Boolean).join(", ") || "No company saved"}</p>
          <div className="two"><label>Status<select id="jstatus" value={cur.status} onChange={e => put(cur.id, { status: e.target.value })}>{STATUS.map(s => <option key={s}>{s}</option>)}</select></label><label>Deadline<input id="jdate" type="date" value={cur.deadline} onChange={e => put(cur.id, { deadline: e.target.value })} /></label></div>
          <label>Notes<textarea id="jnote" value={cur.note} maxLength={1000} placeholder="Contact person, salary you asked for, interview time" onChange={e => put(cur.id, { note: e.target.value })} /></label>
          <div className="opts">{cur.deadline && <><button type="button" className="cta line" onClick={() => save(new Blob([calendar(cur)], { type: "text/calendar" }), "job-deadline.ics")}><Icon name="cal" />Calendar file</button><a className="cta line" href={googleLink(cur)} target="_blank" rel="noopener noreferrer"><Icon name="cal" />Google Calendar</a></>}{cur.url && <a className="cta line" href={cur.url} target="_blank" rel="noopener noreferrer"><Icon name="link" />Open the job</a>}
            <button type="button" className="cta line del" onClick={() => { if (!sure) { setSure(true); return; } setJobs(l => l.filter(j => j.id !== cur.id)); setOpen(null); say("Job deleted"); }}><Icon name="bin" />{sure ? "Yes, delete it" : "Delete"}</button></div></>}
      </motion.div></motion.div>}</AnimatePresence></main>;
}
