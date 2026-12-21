import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { COST, analyse, planFor } from "../engine/fix.js";
import { addSkill, change, setLine } from "../engine/edit.js";
import { COUNTRIES, guessCountry } from "../engine/checks.js";
import { readWord } from "../engine/read.js";
import { TEMPLATES, convert } from "../engine/template.js";
import { compare } from "../engine/match.js";
import { load, newJob, store } from "../engine/jobs.js";
import { CvError } from "../engine/errors.js";
import { JSZip, boxesFor, openFile, paintWord } from "./paint.js";
import { fileName, printPdf, save } from "./print.js";
import { Desk } from "./Desk.jsx";
import { Match, MatchSide } from "./Match.jsx";
import { Board } from "./Board.jsx";
import { Looks } from "./Looks.jsx";
import { Facts } from "./Facts.jsx";
import { Change, Icon, LEVELS, Logo, Pop, Ring, SCAN, Sources, calm, clamp, spring, useCount } from "./parts.jsx";

const TABS = [["cv", "/", "My CV"], ["job", "/job", "Job match"], ["jobs", "/jobs", "My jobs"]], tabNow = () => TABS.find(t => t[1] === location.pathname)?.[0] || "cv";
const NONE = [];

export function App() {
  const [tab, setTab] = useState(tabNow), [doc, setDoc] = useState(null), [past, setPast] = useState([]), [country, setCountry] = useState("BD"), [started, setStarted] = useState(false);
  const [scan, setScan] = useState(true), [run, setRun] = useState(0), [active, setActive] = useState(null), [edit, setEdit] = useState(null), [flipped, setFlipped] = useState(false), [looks, setLooks] = useState(false);
  const [toast, setToast] = useState(null), [gain, setGain] = useState(null), [pop, setPop] = useState(null), [auto, setAuto] = useState(false), [first, setFirst] = useState(null), [error, setError] = useState(""), [busy, setBusy] = useState("Opening the sample CV…"), [over, setOver] = useState(false), [peek, setPeek] = useState(0);
  const [job, setJob] = useState(null), [skill, setSkill] = useState(null), [jobs, setJobs] = useState(load);
  const painted = doc?.painted, cv = painted?.cv, word = painted?.word, file = doc?.file, canEdit = painted?.kind === "docx";

  const live = useMemo(() => (cv ? analyse(cv, file, country) : null), [cv, file, country]), findings = live?.findings || NONE, score = live?.score;
  const match = useMemo(() => (cv && job?.job ? compare(job.job, cv) : null), [cv, job]);
  const counts = Object.fromEntries(LEVELS.map(([k]) => [k, findings.filter(f => f.level === k).length]));
  const cur = findings.find(f => f.id === active), plan = useMemo(() => { const p = cur && planFor(cur, cv, country); return p && !canEdit ? null : p; }, [cur, cv, country, canEdit]);
  const level = cur?.level || findings[0]?.level || "red", inLevel = findings.filter(f => f.level === level), at = findings.indexOf(cur), finished = Boolean(live) && !scan && !findings.length;
  const shown = useCount(score?.total ?? 100, scan ? SCAN : 0.8, run);
  const desk = useRef(), panel = useRef(), working = useRef(false), now = useRef({}); now.current = { doc, findings, score, active, auto, country, word };

  /* tabs */
  const go = id => { const t = TABS.find(t => t[0] === id); if (location.pathname !== t[1]) history.pushState(null, "", t[1]); setTab(id); setPop(null); setFlipped(false); setLooks(false); setEdit(null); setAuto(false); setError(""); };
  useEffect(() => { const back = () => setTab(tabNow()); addEventListener("popstate", back); return () => removeEventListener("popstate", back); }, []);
  useEffect(() => { if (!store(jobs)) setError("This browser doesn't let the page save your job list. Private windows often block it."); }, [jobs]);

  /* open a CV */
  const begin = useCallback((p, f, sample) => {
    p.first = true; setPast([]); setActive(null); setEdit(null); setFlipped(false); setLooks(false); setAuto(false); setGain(null); setToast(null); setSkill(null); setError(""); setFirst(null); before.current = {};
    setCountry(guessCountry(p.cv)); setDoc({ painted: p, file: f, sample }); setScan(true); setRun(n => n + 1);
  }, []);
  const openSample = useCallback(async () => {
    try { const r = await fetch("/samples/weak-cv.docx"), b = await r.blob(); begin(await openFile(new File([b], "Tanvir_Ahmed_CV.docx")), { name: "Tanvir_Ahmed_CV.docx", size: b.size }, true); setBusy(""); }
    catch (e) { console.error(e); setBusy(""); setError("The sample CV didn't load. You can still open your own."); }
  }, []);
  useEffect(() => { openSample(); if (tabNow() !== "cv") setStarted(true); }, []);
  const open = async f => {
    if (!f || working.current) return; working.current = true; setError(""); setBusy("Reading your CV…");
    try { const p = await openFile(f); begin(p, { name: f.name, size: f.size }, false); setStarted(true); }
    catch (e) { if (!(e instanceof CvError)) console.error(e); setError(e instanceof CvError ? e.message : "This file could not be read. Save it again as DOCX or PDF and try once more."); }
    working.current = false; setBusy("");
  };
  useEffect(() => { // when the scan ends, open the first problem
    if (!scan || !painted) return; setFirst(counts);
    const t = setTimeout(() => { setScan(false); setActive(now.current.findings[0]?.id || null); }, calm.matches ? 0 : SCAN * 1000 + 700); return () => clearTimeout(t);
  }, [scan, run, Boolean(painted)]);

  /* changes */
  const land = (next, id, extra = {}) => { // puts a new version of the CV on the desk
    const { doc, score, country } = now.current, old = new Map(doc.painted.cv.lines.map(l => [l.text, true]));
    next.changed = new Set(next.cv.lines.filter(l => !old.has(l.text)).map(l => l.id)); if (next.changed.size > 14 || extra.look) next.changed = null;
    const plus = analyse(next.cv, doc.file, country).score.total - score.total, r = desk.current?.rectOf(id);
    if (plus > 0) setGain({ plus, x: clamp(r ? r.x + r.w / 2 - 40 : 350, 20, 660), y: r ? Math.max(10, r.y - 60) : 260, key: Date.now() });
    setPast(p => [...p.slice(-40), { doc, active: id }]); setDoc({ ...doc, painted: next, ...extra }); setEdit(null);
  };
  const commit = async (runFix, id) => {
    if (working.current) return; working.current = true;
    try { land(await paintWord(change(now.current.doc.painted.word, runFix)), id); }
    catch (e) { console.error(e); setError("That change didn't work on this file, so nothing was changed. Try editing the line by hand."); setAuto(false); }
    working.current = false;
  };
  useEffect(() => { if (!gain) return; const t = setTimeout(() => setGain(null), 1100); return () => clearTimeout(t); }, [gain]);
  const undo = () => { const last = past.at(-1); if (!last) return; setPast(past.slice(0, -1)); last.doc.painted.changed = null; setDoc(last.doc); setActive(last.active || null); setAuto(false); setEdit(null); };
  const safeOnes = canEdit ? findings.map(f => [f, planFor(f, cv, country)]).filter(([f, p]) => p?.safe && !(p.tried?.has(f.id))) : [];
  const tried = useRef(new Set());
  useEffect(() => { // "Do safe fixes" plays them one by one
    if (!auto) { tried.current.clear(); return; }
    const next = safeOnes.find(([f]) => !tried.current.has(f.id));
    if (!next) { const t = setTimeout(() => { setAuto(false); setActive(now.current.findings[0]?.id || null); }, 900); return () => clearTimeout(t); }
    const t = setTimeout(() => { tried.current.add(next[0].id); setActive(next[0].id); commit(next[1].run, next[0].id); }, tried.current.size ? 900 : 500); return () => clearTimeout(t);
  }, [auto, painted]);
  useEffect(() => { // the problem is gone: show that for a moment, then open the next one
    if (scan || auto || !active || cur || tab !== "cv") return;
    const t = setTimeout(() => setActive(findings[0]?.id || null), 950); return () => clearTimeout(t);
  }, [findings, active, scan, auto, tab]);
  const before = useRef({});
  useEffect(() => {
    if (!scan) for (const [k, name] of LEVELS) if (before.current[k] && !counts[k]) { setToast({ text: `Level cleared: ${name}`, key: Date.now() }); break; }
    before.current = scan ? {} : counts;
  }, [findings, scan]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 1900); return () => clearTimeout(t); }, [toast]);
  useEffect(() => setPeek(0), [active, cv]);

  /* typing in the page */
  const base = useRef(null), timer = useRef();
  const beginEdit = i => {
    if (scan || auto || flipped || tab === "jobs" || !started) return;
    if (!canEdit) { setToast({ text: "To type in a PDF, make it editable first", key: Date.now() }); setLooks(true); if (tab !== "cv") go("cv"), setLooks(true); return; }
    base.current = doc; setEdit(i);
  };
  const retype = (i, t) => change(base.current.painted.word, c => setLine(c, c.lines[i], t.trim() ? t : "•".startsWith(t.trim()) ? " " : t));
  const onType = (i, t) => { clearTimeout(timer.current); timer.current = setTimeout(() => { if (!base.current) return; const w = retype(i, t); const c = readWord(w); if (c.lines.length === base.current.painted.cv.lines.length) setDoc({ ...base.current, painted: { ...base.current.painted, cv: c, word: w, changed: null } }); }, 200); };
  const onEnd = async (i, t) => {
    clearTimeout(timer.current); const was = base.current; base.current = null; setEdit(null); if (!was) return;
    if (i == null || was.painted.cv.lines[i].text === t) { setDoc(was); return; }
    try { const next = await paintWord(change(was.painted.word, c => setLine(c, c.lines[i], t))); next.changed = null; setPast(p => [...p, { doc: was, active }]); setDoc({ ...was, painted: next }); }
    catch (e) { console.error(e); setDoc(was); setError("That edit didn't work on this file, so nothing was changed."); }
  };

  /* clean looks, downloads, jobs */
  const useLook = (key, look) => { land(look, active, { look: key }); setLooks(false); setToast({ text: `${TEMPLATES[key].name} look applied`, key: Date.now() }); };
  const makeLook = useCallback(async key => { const { word: w, lost } = convert(cv, key, country); if (lost.length) console.warn("left out while changing the look:", lost.length, "words"); return { ...(await paintWord(w)), lost: lost.length }; }, [cv, country]);
  const download = async kind => {
    setPop(null); const name = fileName(cv, live.facts, kind);
    if (kind === "docx") save(await word.zip(JSZip), name); else { setFlipped(false); printPdf(painted, name); }
  };
  const readJob = async body => {
    setError(""); setBusy("Reading the job…"); let r;
    try { const res = await fetch("/api/job", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); r = await res.json(); } catch { r = { status: "error", message: "The tool couldn't be reached. Check your connection and try again." }; }
    setBusy(""); setSkill(null); setJob({ ...r, url: r.job && body.url ? (/^https?:/i.test(body.url) ? body.url : "https://" + body.url) : "" }); return r;
  };
  const saveJob = () => { const j = job.job; setJobs(list => [newJob({ title: j.title, company: j.company, location: j.location, deadline: j.deadline, url: job.url, match: match && !doc.sample ? `${match.count.found} of ${match.count.all} skills` : "" }), ...list]); setToast({ text: "Saved to My jobs", key: Date.now() }); };
  const putSkill = async name => {
    if (working.current) return; let ok = true; const w = change(word, c => { ok = addSkill(c, name); });
    if (!ok) { setError("Your CV has no Skills section yet. Add one first, or type the skill into a line yourself."); return; }
    working.current = true; try { land(await paintWord(w), null); } finally { working.current = false; }
  };

  /* boxes */
  const marks = useCallback((where, c) => {
    if (tab === "job") return match ? match.skills.flatMap(s => s.marks.flatMap((m, n) => (c.lines[m.line] ? where.rects(c.lines[m.line], m.start, m.end).map(r => ({ ...r, id: s.name, level: "fixed", n })) : []))) : [];
    return boxesFor(findings, where, c, country);
  }, [tab, match, findings, country]);
  const pick = id => { if (scan) return; if (tab === "job") setSkill(id); else { setAuto(false); setLooks(false); setActive(id); } };
  const step = n => { const f = findings[(at + n + findings.length) % findings.length]; if (f) setActive(f.id); };
  useEffect(() => {
    const key = e => { if (e.composedPath()[0].closest?.(".ed,input,textarea,select")) return; if (tab === "cv" && !scan && e.key === "ArrowRight") step(1); else if (tab === "cv" && !scan && e.key === "ArrowLeft") step(-1); else if (e.key === "Escape") { setPop(null); setLooks(false); } else if ((e.ctrlKey || e.metaKey) && e.key === "z" && tab !== "jobs") { e.preventDefault(); undo(); } };
    addEventListener("keydown", key); return () => removeEventListener("keydown", key);
  });

  /* the side panel shows only as many rows as fit, so it never needs to scroll */
  const list = useRef(), [room, setRoom] = useState({ n: 0, tight: 0 });
  useEffect(() => {
    const box = list.current; if (!box) return;
    const fit = () => { const o = box.querySelector("[data-open=true]"), b = o?.querySelector(".body>div"), free = box.clientHeight - (o ? o.firstElementChild.offsetHeight + (b?.offsetHeight || 0) + 4 : 0);
      setRoom(was => { const n = Math.max(0, Math.floor(free / 51)), tight = o && free < 0 ? Math.min(2, was.tight + 1) : was.tight; return was.n === n && was.tight === tight ? was : { n, tight }; }); };
    fit(); const ro = new ResizeObserver(fit); ro.observe(box); const b = box.querySelector("[data-open=true] .body>div"); if (b) ro.observe(b); return () => ro.disconnect();
  }, [active, cv, scan, room.tight, tab, looks, flipped, started]);
  useEffect(() => setRoom(r => (r.tight ? { ...r, tight: 0 } : r)), [active, cv]);
  const others = Math.min(room.n, inLevel.length - 1), here = Math.max(0, inLevel.indexOf(cur)), from = clamp(here - Math.floor(others / 2), 0, Math.max(0, inLevel.length - 1 - others));

  const lost = score?.lost || { red: 0, amber: 0, blue: 0 }, picker = (id, cls, children) => <label className={cls}>{children}<input id={id} type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={e => { const f = e.target.files[0]; e.target.value = ""; open(f); }} /></label>;
  const show = tab === "jobs" ? "board" : !started ? "start" : "work";

  return <MotionConfig reducedMotion="user" transition={spring}><div className={`app ${show}`} onDragOver={e => { if ([...e.dataTransfer.types].includes("Files")) { e.preventDefault(); setOver(true); } }} onDragLeave={e => { if (!e.relatedTarget) setOver(false); }} onDrop={e => { if (e.dataTransfer.files.length) { e.preventDefault(); setOver(false); open(e.dataTransfer.files[0]); if (tab === "jobs") go("cv"); } }}>
    <header className="top">
      <a className="brand" href="/" onClick={e => { e.preventDefault(); go("cv"); }}><Logo /><span className="long">CV Verdict</span></a>
      <nav aria-label="Tools">{TABS.map(([id, href, name]) => <a key={id} href={href} aria-current={tab === id ? "page" : undefined} onClick={e => { e.preventDefault(); if (id !== "cv") setStarted(true); go(id); }}>{name}{id === "jobs" && jobs.length ? <b className="n">{jobs.length}</b> : null}{tab === id && <motion.i layoutId="tab" className="under" />}</a>)}</nav>
      {show === "work" && <div className="acts">
        <button type="button" className="tool" aria-label="Clean look" aria-pressed={looks} onClick={() => { setPop(null); setFlipped(false); if (tab !== "cv") go("cv"); setLooks(!looks || tab !== "cv"); }}><Icon name="look" /><span className="long">Clean look</span></button>
        <span className="menu"><button type="button" className="tool" aria-label="Download" aria-expanded={pop === "save"} onClick={() => setPop(pop === "save" ? null : "save")}><Icon name="save" /><span className="long">Download</span></button>
          <AnimatePresence>{pop === "save" && <Pop key="s" className="down">{canEdit ? <><button type="button" className="row" onClick={() => download("docx")}><b>Word file</b><span>Best for online forms, and easy to change later</span></button><button type="button" className="row" onClick={() => download("pdf")}><b>PDF</b><span>Opens the print window. Choose "Save as PDF".</span></button></> : <p>You already have this PDF. To change it and download a new one, choose "Clean look" first.</p>}</Pop>}</AnimatePresence></span>
        {picker("cvfile", "tool main file", <><Icon name="open" />Open CV</>)}</div>}
      {show === "board" && <div className="acts">{picker("cvfile", "tool main file", <><Icon name="open" />Open CV</>)}</div>}
    </header>

    {show === "start" && <section className="hello"><h1>See your CV the way software sees it</h1><p>Employers often use an ATS, a program that reads and stores CVs. Find what it can't read, fix it with one click, and compare your CV with a job.</p>
      <div className="opts">{picker("cvfile", "cta big file", <><Icon name="open" />Choose your CV</>)}<button type="button" className="cta line big" onClick={() => { setStarted(true); setScan(true); setRun(n => n + 1); setActive(null); }}>Try this sample</button></div>
      <p className="quiet">PDF or Word. Your CV stays in this browser and is never uploaded.</p></section>}

    {show === "work" && tab === "cv" && score && <motion.section key="side" className="side" aria-label="Score" initial={{ x: -60, opacity: 0 }} animate={{ x: 0, opacity: 1 }}>
      <Ring big={score.none && !scan ? "–" : shown} small={score.none && !scan ? "English CVs only" : "ATS score"} label={score.none ? "No score for this CV" : `ATS score ${score.total} out of 100`} parts={score.none && !scan ? [] : [[shown, "#fff"], [lost.red, "var(--red)"], [lost.amber, "var(--amber)"], [lost.blue, "var(--blue)"]]} />
      <ul className="bars">{score.groups.map(g => <li key={g.key}><span className="lg">{g.name}</span><span className="sm">{g.short}</span><em>{scan ? "" : score.none ? "not scored" : `${g.got}/${g.max}`}</em><i><motion.span key={run} initial={{ width: "100%" }} animate={{ width: (score.none ? 0 : (100 * g.got) / g.max) + "%" }} transition={scan ? { duration: SCAN, ease: "linear" } : spring} /></i></li>)}</ul>
      <div className="where"><label htmlFor="country">Job is in</label><select id="country" value={country} onChange={e => { setCountry(e.target.value); setPop("rules"); }}>{Object.entries(COUNTRIES).map(([k, c]) => <option key={k} value={k}>{c.name}</option>)}</select><button type="button" className="how" aria-expanded={pop === "rules"} onClick={() => setPop(pop === "rules" ? null : "rules")}>See its rules</button><button type="button" className="how" aria-expanded={pop === "how"} onClick={() => setPop(pop === "how" ? null : "how")}>How the score works</button></div>
      <AnimatePresence>{pop === "how" && <Pop key="how"><h2>How the score works</h2><p>You start with 100 points. Each problem takes some away, up to the limit of its group:</p>{LEVELS.map(([k, n]) => <p key={k} className={k}><b><i />{n}: {COST[k]}</b></p>)}<p>This is our own score. Every ATS works differently and employers never see this number, so use it to find problems, not as a promise.</p><button type="button" onClick={() => setPop(null)}>Close</button></Pop>}
        {pop === "rules" && <Pop key={"rules" + country}><h2>{COUNTRIES[country].name}</h2>{COUNTRIES[country].rules.map(([t, text, ids]) => <div key={t}><b>{t}</b><p>{text}</p><Sources ids={ids} lead="Source: " /></div>)}<button type="button" onClick={() => setPop(null)}>Close</button></Pop>}</AnimatePresence></motion.section>}
    {show === "work" && tab === "job" && <MatchSide job={job} match={match} skill={skill} />}

    {show !== "board" && <Desk ref={desk} painted={painted} marks={marks} active={tab === "job" ? skill : active} activeMark={tab === "cv" && plan?.mark ? cur?.marks.indexOf(plan.mark) : null} scanning={scan && Boolean(painted)} run={run} flipped={flipped} hold={auto || looks || show === "start" || (tab === "job" && !skill)} edit={edit} gain={gain} stamp={finished && tab === "cv" && show === "work"}
      onPick={(id) => { if (show === "start") { setStarted(true); return; } pick(id); }} onLine={beginEdit} onType={onType} onEnd={onEnd}
      back={tall => cv && <><h2>What software reads</h2><p>Plain text, in the order it comes out of the file.</p>{cv.lines.map((l, i) => { const f = findings.find(f => f.marks.some(m => m.line === i)); return <div key={i} style={{ fontSize: clamp((tall - 190) / (cv.lines.reduce((n, l) => n + Math.ceil(l.text.length / 92), 0) * 1.55), 7, 17), lineHeight: 1.5 }}>{f ? <mark className={f.level}>{l.text}</mark> : l.text}</div>; })}</>} />}
    {show === "work" && <div className="bar"><button type="button" onClick={undo} disabled={!past.length} aria-label="Undo"><Icon name="undo" /><span className="long">Undo</span></button><span className="zoom"><button type="button" aria-label="Zoom out" onClick={() => desk.current.zoomBy(0.8)}>−</button><button type="button" onClick={() => desk.current.all()}>Whole page</button><button type="button" aria-label="Zoom in" onClick={() => desk.current.zoomBy(1.25)}>+</button></span><button type="button" aria-pressed={flipped} aria-label={flipped ? "Show the page" : "Turn the page over to see what software reads"} onClick={() => { setLooks(false); setFlipped(!flipped); }}><Icon name="flip" /><span className="long">{flipped ? "Show the page" : "Software view"}</span></button></div>}

    {show === "work" && <motion.aside ref={panel} className="panel" aria-label="Problems and fixes" initial={{ x: 80, opacity: 0 }} animate={{ x: 0, opacity: 1 }}>
      {tab === "job" ? <Match job={job} match={match} skill={skill} setSkill={setSkill} readJob={readJob} clear={() => { setJob(null); setSkill(null); }} saveJob={saveJob} putSkill={putSkill} canEdit={canEdit} sample={doc?.sample} busy={busy} />
      : flipped && live ? <Facts live={live} cv={cv} file={file} country={COUNTRIES[country].name} />
      : looks ? <Looks make={makeLook} use={useLook} now={doc.look} cancel={() => setLooks(false)} pdf={!canEdit} stamp={painted} />
      : !live ? null : <>
        <div className="levels">{LEVELS.map(([k, name]) => { const n = counts[k], clear = !scan && !n; return <button key={k} type="button" className={clear ? "fixed" : k} aria-pressed={!clear && !scan && level === k} disabled={clear || scan} onClick={() => pick(findings.find(f => f.level === k).id)}><b>{clear ? <motion.span initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }}><Icon name="check" /></motion.span> : n}</b><span>{name}</span><i style={{ width: (first?.[k] ? 100 * clamp(1 - n / first[k], 0, 1) : 0) + "%" }} /></button>; })}</div>
        {scan ? <div className="msg"><h1>Reading your CV</h1><p>Every colour box is a problem. Pink can stop software from reading you, yellow is risky, blue is polish.</p></div>
        : finished ? <div className="msg"><h1>Nothing left to fix</h1><p>All of our checks pass. That doesn't promise that every ATS will read it, so ask a person to read it too.</p><div className="opts">{canEdit && <button type="button" className="cta" onClick={() => download("docx")}><Icon name="save" />Download Word file</button>}<button type="button" className="cta line" onClick={() => go("job")}>Compare with a job</button></div></div>
        : <><div className={"list t" + room.tight} ref={list}>{(cur ? inLevel.slice(from, from + others + 1) : inLevel.slice(0, Math.max(1, room.n))).map(f => { const open = f.id === active; return <div key={f.id} className={"item " + f.level} data-open={open}>
            <button type="button" aria-expanded={open} onClick={() => pick(f.id)}><span>{f.title}</span>{f.gain > 0 && !score.none && <em>+{f.gain}</em>}</button>
            <AnimatePresence initial={false}>{open && <motion.div key="b" className="body" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}><div>
              <p className="why">{f.why}</p>
              {!canEdit ? <><p className="ask">{f.fix}</p></>
              : plan?.safe ? <><Change word={word} cv={cv} run={plan.run} level={f.level} /><div className="opts"><button type="button" className="cta" onClick={() => commit(plan.run, f.id)}>{plan.label}</button></div></>
              : plan?.options ? <><p className="ask">{plan.ask}</p><Change word={word} cv={cv} run={(plan.options[peek] || plan.options[0]).run} mark={(plan.mark || f.marks[0]).line} level={f.level} /><div className="opts">{plan.options.map((o, i) => <button key={o.label} type="button" className={"cta" + (i === peek && plan.options.length > 1 ? " peek" : "")} onPointerEnter={() => setPeek(i)} onFocus={() => setPeek(i)} onClick={() => commit(o.run, f.id)}>{o.label}</button>)}</div></>
              : <><p className="ask">{f.fix}</p>{plan?.edit && <div className="opts"><button type="button" className="cta" onClick={() => beginEdit(plan.line ?? f.marks[0].line)}>Edit this line</button></div>}</>}
              <Sources ids={f.sources} /></div></motion.div>}</AnimatePresence></div>; })}</div>
          <div className="foot"><button type="button" className="sq" aria-label="Previous problem" onClick={() => step(-1)}><Icon name="left" /></button><button type="button" className="sq" aria-label="Next problem" onClick={() => step(1)}><Icon name="right" /></button>
            {canEdit ? <button type="button" className="cta" disabled={auto || !safeOnes.length} onClick={() => setAuto(true)}>{auto ? "Fixing…" : safeOnes.length ? `Do ${safeOnes.length} safe ${safeOnes.length > 1 ? "fixes" : "fix"}` : "The rest needs you"}</button> : <button type="button" className="cta" disabled={findings.some(f => f.id === "scan")} onClick={() => setLooks(true)}>{findings.some(f => f.id === "scan") ? "This needs a new file" : "Make this PDF editable"}</button>}</div></>}
        <p className="made">{doc.sample ? "Sample CV of a made-up person." : file.name + (canEdit ? "." : ". A PDF can't be typed in.")}{canEdit ? " Click any line to type." : ""}</p></>}
    </motion.aside>}
    {show === "board" && <Board jobs={jobs} setJobs={setJobs} say={t => setToast({ text: t, key: Date.now() })} toMatch={() => go("job")} />}

    <AnimatePresence>{toast && <motion.div key={toast.key} className="toast" role="status" style={{ x: "-50%" }} initial={{ y: -110, scale: 0.7 }} animate={{ y: 0, scale: 1 }} exit={{ y: -110 }} transition={{ type: "spring", stiffness: 380, damping: 22 }}>{toast.text}</motion.div>}
      {busy && <motion.div key="busy" className="toast busy" role="status" style={{ x: "-50%" }} initial={{ y: -110 }} animate={{ y: 0 }} exit={{ y: -110 }}>{busy}</motion.div>}
      {error && <motion.div key="err" className="toast bad" role="alert" style={{ x: "-50%" }} initial={{ y: -110 }} animate={{ y: 0 }} exit={{ y: -110 }}><span>{error}</span><button type="button" aria-label="Close this message" onClick={() => setError("")}><Icon name="close" /></button></motion.div>}</AnimatePresence>
    {over && <div className="drophint">Drop your CV here</div>}
  </div></MotionConfig>;
}
