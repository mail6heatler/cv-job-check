import { useEffect, useMemo, useRef, useState } from "react";
import { animate, motion } from "motion/react";
import { SOURCES } from "../engine/sources.js";
import { readWord } from "../engine/read.js";
import { change } from "../engine/edit.js";

export const calm = matchMedia("(prefers-reduced-motion: reduce)");
export const SCAN = 2.1, spring = { type: "spring", stiffness: 170, damping: 26 };
export const LEVELS = [["red", "Fix first"], ["amber", "Risky"], ["blue", "Polish"]];
export const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

const PATHS = { check: "M4 13l5 5L20 6", left: "M15 5l-7 7 7 7", right: "M9 5l7 7-7 7", undo: "M9 6L4 11l5 5M4 11h10a6 6 0 010 12h-2", open: "M12 16V4M7 9l5-5 5 5M4 16v4h16v-4", save: "M12 4v12M7 11l5 5 5-5M4 16v4h16v-4", flip: "M4 8h14l-4-4M20 16H6l4 4", look: "M5 3h14v18H5zM8 8h8M8 12h8M8 16h5", plus: "M12 5v14M5 12h14", close: "M6 6l12 12M18 6L6 18", cal: "M4 6h16v14H4zM4 11h16M8 3v5M16 3v5", link: "M10 14a4 4 0 006 0l3-3a4 4 0 00-6-6l-1 1M14 10a4 4 0 00-6 0l-3 3a4 4 0 006 6l1-1", bin: "M5 7h14M10 4h4M7 7l1 13h8l1-13" };
export const Icon = ({ name }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
export const Logo = () => <svg className="logo" viewBox="0 0 40 40" aria-hidden="true"><path d="M8 3h17l8 8v26H8z" fill="#fff" /><path d="M25 3v8h8z" fill="#b9c1f5" /><rect x="12" y="15" width="14" height="5" rx="1.5" fill="#ff6b95" /><path d="M13 28l4.5 4.5L28 22" fill="none" stroke="#2438e0" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></svg>;

export function useCount(value, seconds, run) { // each new scan starts at 100 and drops as problems turn up
  const [n, setN] = useState(calm.matches ? value : 100), now = useRef(100), last = useRef(run);
  useEffect(() => {
    if (calm.matches) { now.current = value; setN(value); return; }
    if (last.current !== run) { last.current = run; now.current = 100; setN(100); }
    const a = animate(now.current, value, { duration: seconds, ease: seconds > 1 ? "linear" : "easeOut", onUpdate: v => { now.current = v; setN(Math.round(v)); } });
    return () => a.stop();
  }, [value, run]);
  return n;
}

// 100 ticks. "parts" says how many ticks each colour gets, in order.
export function Ring({ parts, big, small, label }) {
  const stops = []; let sum = 0; for (const [n, c] of parts) stops.push([sum += n, c]);
  return <div className="ring" role="img" aria-label={label}>
    <svg viewBox="0 0 224 224">{Array.from({ length: 100 }, (_, i) => { const a = (i * 3.6 - 90) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
      return <line key={i} x1={112 + c * 88} y1={112 + s * 88} x2={112 + c * 110} y2={112 + s * 110} stroke={stops.find(([n]) => i < n)?.[1] || "var(--track)"} />; })}</svg>
    <div className="num"><b>{big}</b><span>{small}</span></div></div>;
}

export const Sources = ({ ids, lead = "Why trust this: " }) => ids.length ? <p className="src">{lead}{ids.map((s, i) => <span key={s}>{i ? ", " : ""}<a href={SOURCES[s].url} target="_blank" rel="noopener noreferrer" title={`${SOURCES[s].title}. ${SOURCES[s].says}`}>{SOURCES[s].org}</a></span>)}</p> : <p className="src">Our own common sense, with no outside source.</p>;

// What one fix would do to the text, before you press it.
export function Change({ word, cv, run, mark, level }) {
  const rows = useMemo(() => {
    if (!word) return [];
    try {
      const next = readWord(change(word, run)), left = [...next.lines.map(l => l.text)], out = [];
      const same = new Map(); for (const t of left) same.set(t, (same.get(t) || 0) + 1);
      const gone = cv.lines.map((l, i) => ({ l, i })).filter(({ l }) => { const n = same.get(l.text) || 0; if (n) same.set(l.text, n - 1); return !n; });
      const now = new Map(next.lines.map(l => [l.id, l.text]));
      for (const { l, i } of gone) out.push({ id: l.id, from: l.text, to: now.get(l.id) === l.text ? null : now.get(l.id) ?? null, mine: i === mark });
      return out.sort((a, b) => b.mine - a.mine).slice(0, 3);
    } catch { return []; }
  }, [word, run]);
  return rows.length ? <div className="change">{rows.map(r => <p key={r.id}><del className={level}>{r.from.replace(/^• /, "")}</del>{r.to == null ? null : <ins>{r.to.replace(/^• /, "")}</ins>}</p>)}</div> : null;
}

export const Pop = ({ children, className = "" }) => <motion.div className={"pop " + className} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 14 }}>{children}</motion.div>;
