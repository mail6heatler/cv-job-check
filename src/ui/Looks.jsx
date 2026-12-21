import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { TEMPLATES } from "../engine/template.js";
import { mount, WIDTH } from "./paint.js";
import { Icon } from "./parts.jsx";

function Thumb({ look }) {
  const host = useRef(), box = useRef(), [k, setK] = useState(0.15);
  useEffect(() => { mount(host.current, look.nodes.map(n => n.cloneNode(true)), "docx"); const ro = new ResizeObserver(() => setK(box.current.clientWidth / WIDTH)); ro.observe(box.current); return () => ro.disconnect(); }, [look]);
  return <span className="thumb" ref={box} aria-hidden="true"><span ref={host} style={{ width: WIDTH, transform: `scale(${k})` }} /></span>;
}
// Three clean designs, each shown with your own text.
export function Looks({ make, use, now, cancel, pdf, stamp }) {
  const [ready, setReady] = useState({}), [error, setError] = useState(""), [taken, setTaken] = useState(false);
  useEffect(() => {
    let live = true; setReady({});
    (async () => { for (const k of Object.keys(TEMPLATES)) { await new Promise(r => setTimeout(r, 40)); if (!live) return; try { const look = await make(k); if (live) setReady(r => ({ ...r, [k]: look })); } catch (e) { console.error(e); setError("This CV couldn't be moved into a clean look. Its text may be hard to read."); return; } } })();
    return () => { live = false; };
  }, [stamp]);
  const lost = Math.max(0, ...Object.values(ready).map(l => l.lost));
  return <div className="msg looks"><h1>{pdf ? "Make it editable" : "Pick a clean look"}</h1>
    <p>{pdf ? "A PDF can't be changed. We move your text into a new Word page, and then every fix works." : "Your text moves into a simple one-column page that software can read."} {lost ? "Check it after: a few words didn't move." : "Every word is kept."} Photos are left out.</p>
    <div className="trio">{Object.entries(TEMPLATES).map(([k, t]) => <button key={k} type="button" disabled={!ready[k] || taken} aria-pressed={now === k} onClick={() => { setTaken(true); use(k, ready[k]); }}>{ready[k] ? <motion.span style={{ display: "block" }} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}><Thumb look={ready[k]} /></motion.span> : <span className="thumb wait" />}<b>{t.name}</b><span>{t.note}</span></button>)}</div>
    {error && <p className="err" role="alert">{error}</p>}
    <div className="opts"><button type="button" className="cta line" onClick={cancel}><Icon name="left" />{pdf ? "Back to the problems" : "Keep my own design"}</button></div></div>;
}
