// Real Word files are changed here the same way the page does it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import JSZip from "jszip";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { WordFile, useXml } from "../src/engine/word.js";
import { readDocx, readPdf, readWord } from "../src/engine/read.js";
import { addSkill, change, setLine, removeLine, untangle } from "../src/engine/edit.js";
import { COST, analyse, planFor, scoreOf } from "../src/engine/fix.js";
import { COUNTRIES, checkCv, guessCountry } from "../src/engine/checks.js";
import { SOURCES } from "../src/engine/sources.js";
import { TEMPLATES, build, convert, outline } from "../src/engine/template.js";
import { compare, wanted } from "../src/engine/match.js";
import { calendar, daysLeft, googleLink, newJob, parse } from "../src/engine/jobs.js";
import { readText } from "../lib/readJob.mjs";

useXml({ Parser: DOMParser, Serializer: XMLSerializer });
const now = new Date(2026, 11, 21), file = { name: "A_CV.docx", size: 9000 };
const weak = async () => readDocx(await readFile("public/samples/weak-cv.docx"), JSZip), strong = async () => readDocx(await readFile("public/samples/strong-cv.docx"), JSZip);
const pdf = async f => readPdf(new Uint8Array(await readFile(f)), pdfjs, { verbosity: 0 }), texts = cv => cv.lines.map(l => l.text);
// A tiny Word file with this body.
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', p = (t, pr = "") => `<w:p><w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ""}<w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
const doc = body => new WordFile(new Map([["[Content_Types].xml", "<Types/>"], ["word/document.xml", `<w:document ${W}><w:body>${body}<w:sectPr/></w:body></w:document>`]])).numbered();
const cell = (...ps) => `<w:tc>${ps.join("")}</w:tc>`, table = (...rows) => `<w:tbl>${rows.map(r => `<w:tr>${r.join("")}</w:tr>`).join("")}</w:tbl>`;

test("the sample goes from 24 to 100 when every fix is used, and keeps its real words", async () => {
  let cv = await weak(), a = analyse(cv, file, "BD", now), word = cv.word, turns = 0;
  assert.equal(a.score.total, 24);
  while (a.findings.length && turns++ < 30) {
    const plan = planFor(a.findings[0], cv, "BD"), run = plan.run || plan.options[0].run, was = a.score.total;
    word = change(word, run); cv = readWord(word); a = analyse(cv, file, "BD", now); assert.ok(a.score.total >= was - COST.blue, a.findings[0]?.id);
  }
  assert.equal(a.score.total, 100);
  const t = texts(cv); assert.equal(t[0], "Tanvir Ahmed");
  for (const s of ["Summary", "Experience", "Education", "Skills", "• Led a team of 3 designers and cut delivery time from 10 days to 6", "Graphic designer with six years of experience in brand and packaging design for food and retail companies.", "• Designed the packaging for a snack range sold in 200 shops"]) assert.ok(t.includes(s), s);
  assert.ok(t.indexOf("Contact") < t.indexOf("Summary") && t.indexOf("Summary") < t.indexOf("Skills"), "contact, then the main part, then the rest");
  const again = await readDocx(await word.zip(JSZip, "nodebuffer"), JSZip); assert.deepEqual(texts(again), t); // the download opens and says the same
  assert.ok(!(await (await JSZip.loadAsync(await word.zip(JSZip, "nodebuffer"))).file("word/document.xml").async("string")).includes("cvid"));
});

test("typing changes only the words that differ, and keeps bold and links", () => {
  const w = doc(`<w:p><w:r><w:t xml:space="preserve">Led a </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>small</w:t></w:r><w:r><w:t xml:space="preserve"> team in Dhaka</w:t></w:r></w:p>`);
  const n = change(w, c => setLine(c, c.lines[0], "Led a large team in Dhaka and Khulna")), s = n.text("word/document.xml");
  assert.equal(readWord(n).lines[0].text, "Led a large team in Dhaka and Khulna"); assert.match(s, /<w:b\/><\/w:rPr><w:t[^>]*>large</); assert.match(s, /in Dhaka and Khulna</);
  assert.equal(readWord(w).lines[0].text, "Led a small team in Dhaka", "the old version is untouched");
  assert.deepEqual(texts(readWord(change(doc(p("one") + p("two")), c => removeLine(c, c.lines[0])))), ["two"]);
});

test("tables come apart without losing a word", () => {
  const w = doc(table([cell(p("Exam")), cell(p("Year")), cell(p("GPA"))], [cell(p("SSC")), cell(p("2014")), cell(p("5.00"))]) + table([cell(p("Father's Name")), cell(p(": Abdul"))], [cell(p("Religion")), cell(p("Islam"))]) + table([cell(p("Experience")), cell(p("Officer, Example Bank"), p("Kept the books"))]));
  const run = planFor(checkCv(readWord(w), {}, now).findings.find(f => f.id === "tables"), readWord(w)).run;
  assert.deepEqual(texts(readWord(change(w, run))), ["Exam, Year, GPA", "SSC, 2014, 5.00", "Father's Name : Abdul", "Religion: Islam", "Experience", "Officer, Example Bank", "Kept the books"]);
});

test("white text from a dark sidebar becomes dark on the white page", () => {
  const w = doc(table([cell(p("Phone 01700 000000", '<w:color w:val="F5F5F5"/>')), cell(p("Experience", "<w:b/>"), p("Officer at Example Bank, looked after the accounts of many customers"))]));
  assert.match(change(w, planFor({ id: "tables", marks: [] }, readWord(w)).run).text("word/document.xml"), /w:val="222222"/);
});

test("tracked changes and comments really leave the file", () => {
  const w = doc(`<w:p><w:r><w:t xml:space="preserve">Good </w:t></w:r><w:del><w:r><w:delText>secret</w:delText></w:r></w:del><w:ins><w:r><w:t>text</w:t></w:r></w:ins><w:r><w:commentReference w:id="1"/></w:r></w:p>`)
    .with([["word/comments.xml", `<w:comments ${W}><w:comment w:id="1">${p("do not send")}</w:comment></w:comments>`], ["word/_rels/document.xml.rels", '<Relationships><Relationship Id="r1" Type="t" Target="comments.xml"/></Relationships>'], ["[Content_Types].xml", '<Types><Override PartName="/word/comments.xml" ContentType="x"/></Types>']]);
  const n = change(w, planFor({ id: "tracked", marks: [] }, readWord(w)).run);
  assert.equal(readWord(n).lines[0].text, "Good text"); assert.ok(![...n.parts].some(([k, v]) => /comments/.test(k) || /secret|do not send|comments\.xml/.test(v)));
});

test("wording fixes read well", () => {
  const fix = (text, id, pick = 0) => { const w = doc(p("Experience", "<w:b/>") + p("• " + text) + p("• Checked the stock of 200 items in the main store every week, and wrote it down")), cv = readWord(w), f = checkCv(cv, {}, now).findings.find(f => f.id === id), plan = planFor(f, cv); return texts(readWord(change(w, plan.run || plan.options[pick].run)))[1].slice(2); };
  assert.equal(fix("Responsible for preparing vouchers every day", "weak"), "Prepared vouchers every day");
  assert.equal(fix("Responsible for managing a team of five", "weak"), "Managed a team of five");
  assert.equal(fix("Helped the manager with monthly reports", "weak"), "Supported the manager with monthly reports");
  assert.equal(fix("I built the new shop website", "pronouns"), "Built the new shop website");
  assert.equal(fix("Known as a hard-working and honest person", "cliche"), "Known as an honest person");
  assert.equal(fix("Sent weekly managment reports", "spelling"), "Sent weekly management reports");
});

test("the score: 100 with no problems, groups have limits, a scan gets 0, and no number for other languages", () => {
  assert.equal(scoreOf([]).total, 100);
  assert.equal(scoreOf([{ id: "tables", level: "red" }]).total, 100 - COST.red);
  assert.equal(scoreOf(["tables", "spaced", "columns", "hidden"].map(id => ({ id, level: "red" }))).groups[0].got, 0);
  assert.equal(scoreOf([{ id: "scan", level: "red", title: "There is almost no text to read" }]).total, 0);
  assert.equal(scoreOf([{ id: "language", level: "amber" }]).none, true);
});

test("country rules differ where the advice differs, and every rule has a source", async () => {
  const cv = await weak(), ids = c => checkCv(cv, file, now, c).findings;
  assert.equal(guessCountry(cv), "BD");
  assert.ok(!ids("BD").some(f => f.id === "references") && ids("US").some(f => f.id === "references") && !ids("UK").some(f => f.id === "references"));
  assert.match(ids("BD").find(f => f.id === "pictures").title, /^4 /); assert.match(ids("US").find(f => f.id === "pictures").title, /^5 /); // the portrait may stay in Bangladesh
  assert.equal(ids("US").find(f => f.id === "personal").level, "amber"); assert.equal(ids("BD").find(f => f.id === "personal").level, "blue");
  for (const c of Object.values(COUNTRIES)) for (const [, , list] of c.rules) { assert.ok(list.length); for (const s of list) assert.ok(SOURCES[s]?.url, s); }
});

test("clean looks keep every word, from Word and from PDF", async () => {
  for (const cv of [await weak(), await strong(), await pdf("test/files/weak-cv.pdf")]) for (const key of Object.keys(TEMPLATES)) {
    const { word, lost } = convert(cv, key, "BD"), after = readWord(word); assert.deepEqual(lost, []);
    assert.ok(!after.layout.tables && !after.layout.columns && !after.layout.pictures); assert.ok(analyse(after, file, "BD", now).score.groups[0].got === 40, key);
    assert.ok(analyse(after, file, "BD", now).score.total >= analyse(cv, file, "BD", now).score.total);
  }
  const o = outline(readWord(convert(await pdf("test/files/weak-cv.pdf"), "modern", "BD").word));
  assert.equal(o.name, "Tanvir Sample"); assert.equal(o.role, "Graphic Designer"); assert.match(build(o, "modern", "US").text("word/document.xml"), /w:w="12240"/);
});

test("two columns: name, contact, main part, then the rest", () => {
  const kind = t => ({ Contact: "personal", Skills: "skills", Experience: "experience" })[t] || null;
  assert.deepEqual(untangle([["Contact", "a@b.co", "Skills", "Word"], ["Name Here", "Experience", "Officer at a very long company name"]], kind, t => t), ["Name Here", "Contact", "a@b.co", "Experience", "Officer at a very long company name", "Skills", "Word"]);
});

const POST = "Accounts Officer\nExample Garments\nAbout the company:\nWe build our own Python tools.\nRequirements:\n- BBA in Accounting\n- 3 to 5 years of experience in a garments factory\n- Tally, advanced Excel and SQL Server\n- Go through documents carefully and express ideas in English\n- Knowledge of L/C\nNice to have:\n- NEBOSH\nBenefits:\n- Free training in Photoshop";
test("job match finds real skills and ignores normal words and company talk", async () => {
  const names = wanted(readText(POST).job).map(w => w.name);
  for (const n of ["Accounting", "Garments", "Tally", "Microsoft Excel", "SQL Server", "English", "Import and export", "NEBOSH"]) assert.ok(names.includes(n), n);
  for (const n of ["Go", "Express", "C", "SQL", "Python", "Photoshop", "BBA"]) assert.ok(!names.includes(n), n);
  const cv = await strong(), r = compare(readText(POST).job, cv, now), hit = r.skills.find(s => s.name === "English").marks[0];
  assert.equal(cv.lines[hit.line].text.slice(hit.start, hit.end), "English"); assert.equal(r.years.min, 3); assert.equal(r.years.max, 5); assert.ok(Math.abs(r.years.have - 5.58) < 0.1); assert.equal(r.degree.ok, true);
  assert.ok(wanted(readText("Developer\nRequirements:\n- Python, Go, PostgreSQL and good documentation habits").job).some(w => w.name === "Go"));
});
test("a skill is added to the Skills section, next to the others", async () => {
  const cv = await strong(), n = readWord(change(cv.word, c => assert.ok(addSkill(c, "Kafka")))); assert.ok(texts(n).some(t => /automated testing, Kafka$/.test(t)));
  const w = readWord(change((await weak()).word, c => assert.ok(addSkill(c, "InDesign")))); assert.equal(texts(w)[texts(w).indexOf("After Effects") + 1], "InDesign");
  assert.equal(addSkill(readWord(doc(p("Hello"))), "X"), false);
});

test("saved jobs: safe to load, right number of days, and a valid calendar file", () => {
  const [j] = parse(JSON.stringify([{ title: "A", url: "javascript:alert(1)", deadline: "soon", status: "Hired", id: 5 }])); assert.equal(j.url, ""); assert.equal(j.deadline, ""); assert.equal(j.status, "Saved"); assert.ok(j.id);
  assert.equal(parse("nonsense"), null); assert.equal(daysLeft("2026-12-22", now), 1); assert.equal(daysLeft("2026-12-20", now), -1); assert.equal(daysLeft("", now), null);
  const job = newJob({ title: "Officer, Accounts; Dhaka", company: "Example", deadline: "2026-12-31", url: "https://example.com/" + "x".repeat(90) }), ics = calendar(job, now);
  assert.match(ics, /DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101/); assert.match(ics, /Officer\\, Accounts\\; Dhaka/); assert.ok(ics.split("\r\n").every(l => Buffer.byteLength(l) <= 75)); assert.match(googleLink(job), /dates=20261231%2F20270101/);
});
