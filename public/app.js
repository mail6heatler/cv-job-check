import { readPdf, readDocx, CvError } from "/cv/read.js";
import { checkCv } from "/cv/checks.js";
import { SOURCES } from "/cv/sources.js";

const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const LEVELS = [["red", "Fix first", "These can stop an ATS from reading your CV, or put you at risk."], ["amber", "Risky", "Worth fixing before you apply."], ["blue", "Polish", "Small changes to layout and wording."]];
const NAMES = { experience: "Experience", education: "Education", skills: "Skills", projects: "Projects", summary: "Summary", certifications: "Certifications", languages: "Languages", awards: "Awards", publications: "Publications", activities: "Activities", interests: "Interests", references: "References", personal: "Personal details" };
let pdfjs = null, report = "", current = null, turn = 0;

/* ---------- reading ---------- */

async function loadPdf() {
  if (!pdfjs) { pdfjs = await import("/vendor/pdf.min.mjs"); pdfjs.GlobalWorkerOptions.workerSrc = "/vendor/pdf.worker.min.mjs"; }
  return pdfjs;
}

async function open(file) {
  const mine = ++turn;
  say("Reading your CV…"); $("result").hidden = true;
  try {
    if (/\.doc$/i.test(file.name)) throw new CvError("This is an old Word file (.doc). Open it in Word or Google Docs, save it as .docx or PDF, and try again.");
    if (!/\.(pdf|docx)$/i.test(file.name)) throw new CvError("This check reads PDF and DOCX files. Save your CV as one of these and try again.");
    if (file.size > 15e6) throw new CvError("This file is over 15 MB, which is far too large for a CV. Remove large pictures, save it again and try the new file.");
    const data = await file.arrayBuffer();
    const cv = /\.pdf$/i.test(file.name)
      ? await readPdf(new Uint8Array(data), await loadPdf(), { cMapUrl: "/vendor/cmaps/", cMapPacked: true, standardFontDataUrl: "/vendor/standard_fonts/", useWasm: false })
      : await readDocx(data, globalThis.JSZip);
    const result = checkCv(cv, { name: file.name, size: file.size });
    if (mine !== turn) { cv.doc?.destroy?.(); return; }
    current?.doc?.destroy?.();
    current = cv;
    show(cv, result, file.name);
    say(null);
    $("result").hidden = false; $("about").hidden = true;
    $("result").scrollIntoView();
  } catch (e) {
    if (mine !== turn) return;
    if (!(e instanceof CvError)) console.error(e);
    say(e instanceof CvError ? e.message : "Something went wrong while reading this file. That is a bug in this tool, not in your CV. Try saving your CV as the other type, PDF or DOCX.", true);
  }
}

function say(text, bad) { const s = $("status"); s.hidden = !text; s.textContent = text || ""; s.className = bad ? "s error" : "dim"; }

/* ---------- showing ---------- */

function show(cv, { findings, good, facts }, name) {
  $("filename").textContent = name;
  const n = l => findings.filter(f => f.level === l).length;
  $("tally").replaceChildren(...[...LEVELS.map(([l, t]) => [l, n(l), t.toLowerCase()]), ["green", good.length, "good"]].map(([l, c, t]) => { const li = el("li"); li.append(el("b", c, l), el("span", t)); return li; }));

  $("list").replaceChildren(...LEVELS.flatMap(([l, title, about]) => {
    const own = findings.filter(f => f.level === l);
    if (!own.length) return [];
    const box = el("div", null, "group");
    box.append(el("h3", title, l), el("p", about, "dim"), ...own.map((f, i) => card(f, l === "red" && i === 0)));
    return [box];
  }));
  if (!findings.length) $("list").append(el("h3", "No problems found"), el("p", "Our checks found nothing to fix. Ask a person to read it too, because rules can't judge whether your CV fits the job."));

  $("cv").replaceChildren(...paper(cv.lines, findings));
  $("cv").scrollTop = 0;

  const list = facts.sections.map(s => NAMES[s]).join(", ");
  $("facts").replaceChildren(...[["Name", facts.name], ["Email", facts.email], ["Phone", facts.phone], ["Sections", list], ["Length", [facts.pages && `${facts.pages} ${facts.pages === 1 ? "page" : "pages"}`, `${facts.words} words`].filter(Boolean).join(", ")]].flatMap(([k, v]) => [el("dt", k), el("dd", v || "Not found", v ? "" : "red s")]));
  links(facts.links);
  $("goodsum").textContent = `What is already good (${good.length})`;
  $("good").replaceChildren(...good.map(g => el("li", g)));
  $("orig").hidden = !cv.doc; $("orig").open = false; $("pages").replaceChildren();
  report = [`CV check: ${name}`, "", ...findings.flatMap(f => [`[${LEVELS.find(x => x[0] === f.level)[1]}] ${f.title}`, `Why: ${f.why}`, `Fix: ${f.fix}`, f.sources.length ? `Source: ${f.sources.map(s => `${SOURCES[s].org}, ${SOURCES[s].url}`).join("; ")}` : "Source: common sense, no outside source", ""]), "Already good: " + good.join("; ")].join("\n");
}

function card(f, open) {
  const d = el("details", null, "f"), s = el("summary", null, f.level), box = el("div");
  d.id = "f-" + f.id; d.open = open;
  s.append(el("span", f.title));
  box.append(el("p", f.why), el("p", f.fix, "fix"));
  if (f.marks.length) {
    const steps = el("div", null, "steps"), b = el("button", f.marks.length > 1 ? `Show in the text (${f.marks.length})` : "Show in the text", "plain"), where = el("span", "", "dim");
    let at = -1;
    b.type = "button";
    b.onclick = () => { at = (at + 1) % f.marks.length; if (f.marks.length > 1) { b.textContent = "Show the next one"; where.textContent = `${at + 1} of ${f.marks.length}`; } goTo(f.id, at); };
    steps.append(b, where); box.append(steps);
  }
  const src = el("ul", null, "src");
  if (!f.sources.length) src.append(el("li", "This one is common sense. It has no outside source."));
  for (const key of f.sources) {
    const x = SOURCES[key], li = el("li"), a = el("a", `${x.org}: ${x.title}`);
    a.href = x.url; a.target = "_blank"; a.rel = "noopener noreferrer";
    li.append(a, ` (${x.kind}, checked ${x.checked}). ${x.says}`); src.append(li);
  }
  box.append(src); d.append(s, box);
  return d;
}

// Draws the text with highlights. Where problems overlap, the most serious color wins and a tap opens that one.
function paper(lines, findings) {
  const by = lines.map(() => []);
  findings.forEach((f, rank) => f.marks.forEach((m, k) => by[m.line]?.push({ ...m, id: f.id, level: f.level, rank, k })));
  const WHERE = { header: "Page header (many readers skip this)", footer: "Page footer (many readers skip this)", textbox: "Text box (many readers skip this)", table: "Table" };
  let last = "body", page = 1;
  return lines.flatMap((l, i) => {
    const out = [], div = el("div"), cuts = [...new Set([0, l.text.length, ...by[i].flatMap(m => [m.start, m.end])])].filter(c => c >= 0 && c <= l.text.length).sort((a, b) => a - b);
    if (l.part !== last) { if (WHERE[l.part]) out.push(el("small", WHERE[l.part])); last = l.part; }
    if (l.page !== page) { out.push(el("small", `Page ${l.page}`)); page = l.page; }
    if (["header", "footer", "textbox"].includes(l.part)) div.className = "far";
    for (let c = 0; c < cuts.length - 1; c++) {
      const t = l.text.slice(cuts[c], cuts[c + 1]), hit = by[i].filter(m => m.start <= cuts[c] && m.end >= cuts[c + 1]).sort((a, b) => a.rank - b.rank);
      if (!hit.length) { div.append(t); continue; }
      const m = el("mark", t, hit[0].level);
      m.dataset.on = hit.map(h => `${h.id}:${h.k}`).join(" ") + " ";
      m.onclick = () => openCard(hit[0].id);
      div.append(m);
    }
    out.push(div);
    return out;
  });
}

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
function goTo(id, k) {
  document.querySelectorAll("mark.now").forEach(m => m.classList.remove("now"));
  const hits = [...document.querySelectorAll("mark")].filter(m => ` ${m.dataset.on}`.includes(` ${id}:${k} `));
  hits.forEach(m => m.classList.add("now"));
  if (!hits[0]) return;
  const box = $("cv"), r = hits[0].getBoundingClientRect(), b = box.getBoundingClientRect();
  box.scrollTo({ top: box.scrollTop + r.top - b.top - b.height / 3, behavior: calm() });
  if (b.top < 0 || b.top > innerHeight * 0.6) box.parentElement.scrollIntoView({ behavior: calm() });
}
function openCard(id) {
  const d = $("f-" + id); if (!d) return;
  document.querySelectorAll("mark.now").forEach(m => m.classList.remove("now"));
  d.open = true; d.scrollIntoView({ behavior: calm(), block: "center" }); d.querySelector("summary").focus({ preventScroll: true });
}

/* ---------- links, original pages, report ---------- */

function links(urls) {
  const box = $("links"); box.replaceChildren();
  if (!urls.length) return;
  const some = urls.slice(0, 12), ul = el("ul"), rows = new Map();
  for (const u of some) { const li = el("li", u); rows.set(u, li); ul.append(li); }
  const b = el("button", `Check if ${some.length === 1 ? "this link opens" : `these ${some.length} links open`}`, "plain"), note = el("p", "Only the web addresses are sent to our server for this, never your CV.", "dim");
  b.type = "button";
  b.onclick = async () => {
    b.disabled = true; b.textContent = "Checking…";
    try {
      const r = await fetch("/api/links", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ urls: some }) });
      if (!r.ok) throw new Error(String(r.status));
      for (const x of (await r.json()).links) rows.get(x.url)?.replaceChildren(x.url, ": ", el("span", { opens: "Opens", broken: "Doesn't open", unsure: "Not sure", skipped: "Check it yourself" }[x.status], "s " + { opens: "green", broken: "red", unsure: "amber", skipped: "amber" }[x.status]), x.message ? ` ${x.message}` : "");
      b.remove();
    } catch { b.disabled = false; b.textContent = "Try again"; note.textContent = "The link check didn't work. Check your connection and try again."; }
  };
  box.append(el("h3", "Links"), ul, b, note);
}

$("orig").addEventListener("toggle", async () => {
  const doc = current?.doc, box = $("pages");
  if (!$("orig").open || !doc || box.childElementCount) return;
  for (let n = 1; n <= doc.numPages && current?.doc === doc; n++) {
    const page = await doc.getPage(n), v = page.getViewport({ scale: Math.min(2, 1400 / page.getViewport({ scale: 1 }).width) }), c = el("canvas");
    c.width = v.width; c.height = v.height; c.setAttribute("role", "img"); c.setAttribute("aria-label", `Page ${n} of your CV`);
    await page.render({ canvas: c, viewport: v }).promise;
    if (current?.doc === doc) box.append(c);
  }
});

$("copy").onclick = async () => {
  try { await navigator.clipboard.writeText(report); $("copy").textContent = "Copied"; } catch { $("copy").textContent = "Your browser blocked copying"; }
  setTimeout(() => { $("copy").textContent = "Copy this report"; }, 2500);
};

/* ---------- choosing a file ---------- */

$("file").addEventListener("change", e => { const f = e.target.files[0]; if (f) open(f); e.target.value = ""; });
const drop = $("drop");
for (const t of ["dragover", "dragenter"]) document.addEventListener(t, e => { e.preventDefault(); drop.classList.add("over"); });
document.addEventListener("dragleave", e => { if (!e.relatedTarget) drop.classList.remove("over"); });
document.addEventListener("drop", e => { e.preventDefault(); drop.classList.remove("over"); const f = e.dataTransfer.files[0]; if (f) open(f); });
document.querySelectorAll("[data-sample]").forEach(b => { b.onclick = async () => {
  try { const r = await fetch("/samples/" + b.dataset.sample); if (!r.ok) throw new Error(); open(new File([await r.arrayBuffer()], b.dataset.sample)); } catch { say("The sample couldn't be loaded. Check your connection and try again.", true); }
}; });
