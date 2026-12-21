const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const LABEL = { read: "Read fully", partial: "Read, please check it", paste: "Can't read this link", error: "Didn't work" };
const nice = d => d && new Date(d + "T00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

function show(r) {
  const out = $("out"), j = r.job;
  out.replaceChildren(el("p", LABEL[r.status], "s " + r.status));
  if (!j) {
    out.append(el("p", r.message));
    if (r.status === "paste") { out.append(el("p", "Open the job yourself, copy its text and paste it below.")); $("pd").open = true; }
    return;
  }
  out.append(el("h2", j.title || "No title found"), el("p", j.company || "Company not found", "dim"));
  if (j.closed) out.append(el("p", "This job looks closed.", "s error"));
  else if (j.note) out.append(el("p", j.note, "partial"));
  const dl = el("dl");
  for (const [k, v] of [["Location", j.location], ["Job type", j.type], ["Salary", j.salary], ["Posted", nice(j.posted)], ["Deadline", nice(j.deadline)], ["How it was read", r.method]])
    dl.append(el("dt", k), el("dd", v || "Not found", v ? "" : "dim"));
  out.append(dl, el("h3", `Requirements found: ${j.requirements.length}`));
  if (j.requirements.length) { const ul = el("ul"); j.requirements.forEach(x => ul.append(el("li", x))); out.append(ul); }
  else out.append(el("p", "No clear requirements list. The full text below is still usable.", "dim"));
  const d = el("details"); d.append(el("summary", "Full job text"), el("pre", j.description)); out.append(d);
}

async function ask(form, body, tag) {
  const b = form.querySelector("button"), was = b.textContent;
  b.disabled = true; b.textContent = "Reading…";
  let r;
  try {
    const res = await fetch("/api/job", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    r = await res.json();
  } catch { r = { status: "error", message: "Couldn't reach the tool. Check your connection and try again." }; }
  b.disabled = false; b.textContent = was;
  show(r);
  const li = el("li"); li.append(el("span", r.job?.title ? `${tag}: ${r.job.title}` : tag), el("span", LABEL[r.status], "s " + r.status));
  $("log").hidden = false; $("log").querySelector("ul").prepend(li);
}
$("f1").addEventListener("submit", e => { e.preventDefault(); const v = $("url").value.trim(); let h = v; try { h = new URL(/^https?:/i.test(v) ? v : "https://" + v).hostname.replace(/^www\./, ""); } catch {} ask(e.target, { url: v }, h); });
$("f2").addEventListener("submit", e => { e.preventDefault(); ask(e.target, { text: $("text").value }, "Pasted text"); });
