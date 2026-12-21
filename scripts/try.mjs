// Runs every fix on a CV from the command line: node scripts/try.mjs file.docx [BD|US|UK|any] [out.docx]
import { readFile, writeFile } from "node:fs/promises";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import JSZip from "jszip";
import { WordFile, useXml } from "../src/engine/word.js";
import { readWord } from "../src/engine/read.js";
import { change } from "../src/engine/edit.js";
import { analyse, planFor } from "../src/engine/fix.js";
import { guessCountry } from "../src/engine/checks.js";
useXml({ Parser: DOMParser, Serializer: XMLSerializer });
const [path, c, out] = process.argv.slice(2), file = { name: path.split("/").pop() };
let word = await WordFile.open(await readFile(path), JSZip), cv = readWord(word); const country = c || guessCountry(cv);
let a = analyse(cv, file, country), n = 0; const skip = new Set();
console.log(country, "score", a.score.total, a.findings.map(f => `${f.level[0]}:${f.id}`).join(" "));
while (n++ < 60) {
  const f = a.findings.find(f => !skip.has(f.id)); if (!f) break;
  const p = planFor(f, cv, country), run = p?.run || p?.options?.at(-1)?.run;
  if (!run) { skip.add(f.id); continue; }
  const was = JSON.stringify(f.marks) + f.id; word = change(word, run); cv = readWord(word); a = analyse(cv, file, country);
  const again = a.findings.find(x => x.id === f.id); if (again && JSON.stringify(again.marks) + again.id === was) { console.log("  NO CHANGE", f.id); skip.add(f.id); }
  console.log(`  ${f.id} → ${p.label || p.options.at(-1).label} → ${a.score.total}`);
}
console.log("left:", a.findings.map(f => f.id).join(" ") || "nothing"); if (process.env.TEXT) console.log(cv.lines.map(l => l.text).join("\n"));
if (out) await writeFile(out, await word.zip(JSZip, "nodebuffer"));
