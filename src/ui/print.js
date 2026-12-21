// Saves files on the person's own computer. Nothing is uploaded.
export function save(blob, name) {
  const a = document.createElement("a"), url = URL.createObjectURL(blob); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export const fileName = (cv, facts, ext) => `${(facts.name || "My").replace(/\s+/g, "_").replace(/[^\p{L}\p{M}\p{N}_-]/gu, "").slice(0, 50) || "My"}_CV.${ext}`;

// PDF: opens the browser's print window with only the CV in it. Real text, so an ATS can read it.
// The side margins come from the page itself. The table repeats the top and bottom margin on every sheet.
export function printPdf(painted, title) {
  document.getElementById("print")?.remove();
  const box = document.createElement("div"); box.id = "print"; const root = box.attachShadow({ mode: "open" });
  const host = document.querySelector(".host.docx")?.shadowRoot; if (!host) return;
  const css = document.createElement("style"); css.textContent = `section.docx{box-shadow:none!important;margin:0!important;min-height:0!important;width:auto!important;padding-top:0!important;padding-bottom:0!important;overflow:visible!important;background:#fff}table.sheet{width:100%;border-collapse:collapse}table.sheet>*>tr>td{padding:0}p,li{break-inside:avoid}a{color:inherit}`;
  root.append(...[...host.children].filter(n => n.nodeName === "STYLE").map(n => n.cloneNode(true)), css);
  const sections = [...host.children].filter(n => n.nodeName === "SECTION"), first = sections[0], look = getComputedStyle(first), size = [first.style.width, first.style.minHeight];
  sections.forEach((s, i) => {
    const t = document.createElement("table"), pad = (tag, h) => { const g = document.createElement(tag), r = g.appendChild(document.createElement("tr")).appendChild(document.createElement("td")); r.style.height = h; return g; }, b = document.createElement("tbody"), c = s.cloneNode(true);
    t.className = "sheet"; if (i) t.style.breakBefore = "page"; b.appendChild(document.createElement("tr")).appendChild(document.createElement("td")).appendChild(c);
    t.append(pad("thead", look.paddingTop), b, pad("tfoot", look.paddingBottom)); root.append(t);
  });
  const page = document.createElement("style"); page.id = "page-size"; document.getElementById("page-size")?.remove();
  page.textContent = `@page{size:${size[0] && size[1] ? size.join(" ") : "A4"};margin:0}`; document.head.append(page);
  document.body.append(box); const was = document.title; document.title = title.replace(/\.pdf$/, ""); // browsers use the page title as the file name
  const end = () => { document.title = was; box.remove(); page.remove(); removeEventListener("afterprint", end); }; addEventListener("afterprint", end);
  window.print();
}
