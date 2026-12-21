import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, animate, motion, useMotionValue } from "motion/react";
import { WIDTH as W, locator, mount } from "./paint.js";
import { SCAN, calm, clamp, spring } from "./parts.jsx";

const keyOf = t => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "").slice(0, 40);

function Editor({ box, text, onType, onEnd }) {
  const ref = useRef();
  useEffect(() => { const el = ref.current; el.textContent = text; el.focus({ preventScroll: true }); const s = getSelection(); s.selectAllChildren(el); s.collapseToEnd(); }, []);
  const read = () => ref.current.textContent.replace(/\s*\n\s*/g, " ").replace(/\u00a0/g, " ");
  return <span ref={ref} className="ed" contentEditable suppressContentEditableWarning role="textbox" aria-label="Edit this line" style={box} onInput={() => onType(read())} onBlur={() => onEnd(read())}
    onPaste={e => { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData.getData("text/plain").replace(/\s+/g, " ")); }}
    onKeyDown={e => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); ref.current.blur(); } e.stopPropagation(); }} />;
}

// The CV on a desk. The page never scrolls: a camera moves across it instead.
export function Desk({ ref, painted, marks, active, activeMark, scanning, run, flipped, back, edit, gain, stamp, onPick, onLine, onType, onEnd, onMounted, hold }) {
  const stage = useRef(), host = useRef(), where = useRef(null), drawn = useRef(null), spots = useRef([]);
  const x = useMotionValue(0), y = useMotionValue(0), z = useMotionValue(0.5);
  const [boxes, setBoxes] = useState([]), [finder, setFinder] = useState(null), [turning, setTurning] = useState(false), [glide, setGlide] = useState(0), [flash, setFlash] = useState([]), [tall, setTall] = useState(1123), [editBox, setEditBox] = useState(null);
  const moving = useRef(0), now = useRef({}); now.current = { boxes, active, activeMark, flipped, hold };

  const fly = useCallback((rect, soft = true) => {
    const s = stage.current, p = host.current; if (!s || !p || !s.clientWidth) return;
    const w = s.clientWidth, h = s.clientHeight, H = p.offsetHeight, one = Math.min((w - 40) / W, (h - 36) / Math.min(H, 1160)), all = Math.min((w - 40) / W, (h - 36) / H), over = Math.max(all, one * 0.5);
    const k = rect ? clamp(Math.min((w - 50) / (rect.w + 130), (h - 50) / (rect.h + 200)), over, 1.25) : over;
    const fit = (size, box, mid) => (box * k + 40 <= size ? (size - box * k) / 2 : clamp(size / 2 - mid * k, size - box * k - 26, 22));
    const to = [fit(w, W, rect ? rect.x + rect.w / 2 : W / 2), fit(h, H, rect ? rect.y + rect.h / 2 : 0), k];
    [x, y, z].forEach((v, i) => { if (soft && !calm.matches) animate(v, to[i], spring); else { v.stop(); v.set(to[i]); } });
  }, []);
  const rectOf = useCallback((id, n) => {
    const mine = now.current.boxes.filter(b => b.id === id); if (!mine.length) return null;
    const pick = n != null && mine.some(b => b.n === n) ? n : Math.min(...mine.map(b => b.n)), set = mine.filter(b => b.n === pick), a = Math.min(...set.map(b => b.x)), b = Math.min(...set.map(q => q.y));
    return { x: a, y: b, w: Math.max(...set.map(q => q.x + q.w)) - a, h: Math.max(...set.map(q => q.y + q.h)) - b, level: set[0].level };
  }, []);
  const zoomBy = (f, cx, cy) => {
    const s = stage.current, k = clamp(z.get() * f, 0.15, 2.4), q = k / z.get(); cx ??= s.clientWidth / 2; cy ??= s.clientHeight / 2;
    [x, y, z].forEach(v => v.stop()); x.set(cx - (cx - x.get()) * q); y.set(cy - (cy - y.get()) * q); z.set(k);
  };
  const pan = (dx, dy) => { const s = stage.current, k = z.get(); [x, y, z].forEach(v => v.stop()); x.set(clamp(x.get() + dx, 90 - W * k, s.clientWidth - 90)); y.set(clamp(y.get() + dy, 90 - host.current.offsetHeight * k, s.clientHeight - 90)); };
  useImperativeHandle(ref, () => ({ fly, zoomBy, rectOf, where: () => where.current, all: () => fly(null) }));

  /* put the page on the desk; lines glide from where they were */
  useLayoutEffect(() => {
    if (!painted) return;
    const fresh = drawn.current !== painted.nodes, old = spots.current;
    if (fresh) { mount(host.current, painted.nodes, painted.kind); drawn.current = painted.nodes; }
    const here = (where.current = locator(host.current, painted)); setTall(host.current.offsetHeight);
    const list = [], done = new Set();
    painted.cv.lines.forEach(l => { const el = here.element(l); if (painted.kind === "docx" && (!el || done.has(el))) return; done.add(el); const r = here.rects(l, 0, l.src.length)[0]; if (r) list.push({ key: keyOf(l.text), id: l.p?.getAttribute("cvid"), x: r.x, y: r.y, el }); });
    setBoxes(marks(here, painted.cv)); // measured before anything starts to move
    if (fresh && painted.changed?.size) setFlash(painted.cv.lines.filter(l => painted.changed.has(l.id)).slice(0, 12).flatMap(l => here.rects(l, 0, l.src.length).slice(0, 3).map((r, i) => ({ ...r, key: l.id + i })))); else if (fresh) setFlash([]);
    if (fresh && old.length && painted.kind === "docx" && !calm.matches && !painted.first) {
      let moved = 0;
      for (const s of list) { const was = old.find(o => o.key && o.key === s.key) || (old.kind === "docx" && old.find(o => o.id === s.id)); if (!was || Math.hypot(was.x - s.x, was.y - s.y) < 3) continue; moved++; s.el.animate([{ transform: `translate(${was.x - s.x}px,${was.y - s.y}px)` }, { transform: "none" }], { duration: 850, easing: "cubic-bezier(.2,.85,.25,1)", delay: Math.min(260, s.y * 0.22), fill: "backwards" }); }
      if (moved > 3) { setGlide(g => g + 1); moving.current = Date.now() + 1200; }
    }
    list.kind = painted.kind; spots.current = list;
    onMounted?.();
  }, [painted]);
  useLayoutEffect(() => { if (where.current && painted && moving.current < Date.now()) setBoxes(marks(where.current, painted.cv)); }, [marks]);
  useEffect(() => { if (!flash.length) return; const t = setTimeout(() => setFlash([]), 1150); return () => clearTimeout(t); }, [flash]);
  useEffect(() => { // web fonts change widths and lines may still be gliding, so measure again once all is still
    if (!painted) return; const again = () => { if (!where.current || moving.current > Date.now()) return; const fresh = marks(where.current, painted.cv); setTall(host.current.offsetHeight); setBoxes(old => (old.length === fresh.length && old.every((b, i) => Math.abs(b.x - fresh[i].x) + Math.abs(b.y - fresh[i].y) + Math.abs(b.w - fresh[i].w) < 1.5) ? old : fresh)); };
    const wait = Math.max(0, moving.current - Date.now()), ts = [120, 700, 2500].map(t => setTimeout(again, wait + t)); return () => ts.forEach(clearTimeout);
  }, [painted, marks]);

  /* follow the open problem */
  useEffect(() => {
    if (scanning || edit != null) { setFinder(null); return; }
    const t = setTimeout(() => { const r = flipped || hold ? null : rectOf(active, activeMark); setFinder(r); fly(r); }, painted?.changed ? 900 : 0);
    return () => clearTimeout(t);
  }, [active, activeMark, boxes, scanning, edit, flipped, hold]);
  useLayoutEffect(() => { if (scanning) fly(null, false); }, [scanning, run]);
  const turned = useRef(false); useEffect(() => { if (!turned.current) { turned.current = true; return; } setTurning(true); setFinder(null); }, [flipped]);

  useEffect(() => {
    const s = stage.current, wheel = e => { e.preventDefault(); if (e.ctrlKey || e.metaKey) { const r = s.getBoundingClientRect(); zoomBy(Math.exp(-e.deltaY / 240), e.clientX - r.left, e.clientY - r.top); } else pan(-e.deltaX, -e.deltaY); };
    s.addEventListener("wheel", wheel, { passive: false });
    const ro = new ResizeObserver(() => fly(now.current.flipped || now.current.hold ? null : rectOf(now.current.active, now.current.activeMark), false)); ro.observe(s);
    return () => { s.removeEventListener("wheel", wheel); ro.disconnect(); };
  }, []);
  const touch = useRef(new Map()), moved = useRef(false);
  const down = e => { if (e.target.closest?.(".ed")) return; touch.current.set(e.pointerId, [e.clientX, e.clientY]); if (touch.current.size === 1) moved.current = false; };
  const move = e => {
    const t = touch.current, was = t.get(e.pointerId); if (!was) return;
    const dx = e.clientX - was[0], dy = e.clientY - was[1];
    if (t.size === 2) { const o = [...t].find(([id]) => id !== e.pointerId)[1], r = stage.current.getBoundingClientRect(); moved.current = true;
      zoomBy(Math.hypot(e.clientX - o[0], e.clientY - o[1]) / (Math.hypot(was[0] - o[0], was[1] - o[1]) || 1), (e.clientX + o[0]) / 2 - r.left, (e.clientY + o[1]) / 2 - r.top); }
    else { if (!moved.current && Math.hypot(dx, dy) < 6) return; if (!moved.current) { moved.current = true; stage.current.classList.add("drag"); try { stage.current.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } } pan(dx, dy); }
    t.set(e.pointerId, [e.clientX, e.clientY]);
  };
  const up = e => { touch.current.delete(e.pointerId); stage.current.classList.remove("drag"); };
  const click = e => { if (moved.current || scanning || flipped || !where.current || e.target.closest?.(".box,.ed")) return; const i = where.current.lineAt(e.clientX, e.clientY); if (i >= 0) onLine?.(i); };

  useLayoutEffect(() => { // the typing box takes the look of the line it covers
    if (edit == null || !painted || !where.current) { setEditBox(null); return; }
    const l = painted.cv.lines[edit], from = l.bullet ? 2 : 0, rs = where.current.rects(l, from, l.src.length); if (!rs.length) { setEditBox(null); onEnd(null); return; }
    const el = where.current.element(l), walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); walk.nextNode(); const cs = getComputedStyle(walk.currentNode?.parentElement || el), a = Math.min(...rs.map(r => r.x)), b = Math.min(...rs.map(r => r.y));
    setEditBox({ left: a - 4, top: b - 2, width: Math.max(180, W - a - 40), fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight, fontStyle: cs.fontStyle, lineHeight: rs.length > 1 ? (Math.max(...rs.map(r => r.y + r.h)) - b) / rs.length + "px" : Math.max(rs[0].h, parseFloat(cs.fontSize) * 1.15) + "px", minHeight: Math.max(...rs.map(r => r.y + r.h)) - b + 4 });
    fly({ x: a, y: b, w: Math.max(...rs.map(r => r.w)), h: Math.max(...rs.map(r => r.y + r.h)) - b });
  }, [edit]);
  const line = edit != null && painted ? painted.cv.lines[edit] : null;

  return <main className="stage" ref={stage} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={click} aria-label="Your CV">
    <motion.div className="world" style={{ x, y, scale: z, originX: 0, originY: 0, willChange: "auto" }}>
      <motion.div className={"flip" + (flipped || turning ? " three" : "")} onAnimationComplete={() => setTurning(false)} initial={false} animate={{ rotateY: flipped ? 180 : 0 }} style={{ transformPerspective: 2600 }} transition={{ type: "spring", stiffness: 90, damping: 17 }}>
        <div className={"face front" + (painted?.kind === "docx" ? " can" : "")}>
          <div ref={host} className={"host " + (painted?.kind || "")} />
          <motion.div key={glide} className={"boxes" + (scanning ? " scan" : "") + (active && !scanning ? " focus" : "")} initial={glide ? { opacity: 0 } : false} animate={{ opacity: 1 }} transition={{ delay: glide ? 0.55 : 0, duration: 0.3 }}>
            {boxes.map((b, i) => <button key={i} type="button" tabIndex={-1} aria-hidden="true" className={`box ${b.level}${b.area ? " area" : ""}${b.id === active ? " on" : ""}`} style={{ left: b.x, top: b.y, width: b.w, height: b.h, "--d": (b.y / tall * SCAN).toFixed(2) + "s" }} onClick={() => { if (!moved.current && !scanning) onPick(b.id, b.n); }} />)}
          </motion.div>
          {flash.map(r => <i key={r.key} className="flash" style={{ left: r.x, top: r.y, width: r.w, height: r.h }} />)}
          <AnimatePresence>{finder && edit == null && !flipped && <motion.div key="finder" className="finder" aria-hidden="true" initial={{ opacity: 0, x: finder.x - 60, y: finder.y - 60, width: finder.w + 120, height: finder.h + 120 }} animate={{ opacity: 1, x: finder.x - 15, y: finder.y - 13, width: finder.w + 30, height: finder.h + 26 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 260, damping: 24 }}><i /><i /><i /><i /></motion.div>}</AnimatePresence>
          {line && editBox && <Editor key={edit} box={editBox} text={line.text.slice(line.bullet ? 2 : 0)} onType={t => onType(edit, (line.bullet ? "• " : "") + t)} onEnd={t => onEnd(edit, (line.bullet ? "• " : "") + t)} />}
          {scanning && !calm.matches && <motion.div key={"beam" + run} className="beam" aria-hidden="true" initial={{ y: 0 }} animate={{ y: tall }} transition={{ duration: SCAN, ease: "linear" }} />}
          <AnimatePresence>{gain && <motion.div key={gain.key} className="gain" aria-hidden="true" style={{ left: gain.x, top: gain.y }} initial={{ scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 1, y: -14 }} exit={{ opacity: 0, y: -70 }} transition={{ type: "spring", stiffness: 420, damping: 18 }}>+{gain.plus}</motion.div>}</AnimatePresence>
          <AnimatePresence>{stamp && <motion.div key="stamp" className="stamp" initial={{ scale: 3.2, opacity: 0, rotate: -2 }} animate={{ scale: 1, opacity: 1, rotate: -9 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 340, damping: 21, delay: 0.7 }}>All checks passed</motion.div>}</AnimatePresence>
        </div>
        {(flipped || turning) && <div className="back face" aria-hidden={!flipped}>{back(tall)}</div>}
      </motion.div>
    </motion.div>
  </main>;
}
