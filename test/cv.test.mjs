import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import JSZip from "jszip";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { readPdf, readDocx, CvError } from "../src/engine/read.js";
import { checkCv, headingKind, findDates, findRanges, contact } from "../src/engine/checks.js";
import { SOURCES } from "../src/engine/sources.js";
import { useXml } from "../src/engine/word.js";
import { checkLink } from "../api/links.mjs";
import { PageError } from "../lib/fetchPage.mjs";

useXml({ Parser: DOMParser, Serializer: XMLSerializer });
const now = new Date(2026, 11, 21), empty = { tables: 0, columns: null, textboxes: 0, icons: 0, pictures: 0, charts: 0, scanned: [], hidden: [], tracked: 0, comments: 0, pageNumbers: false, iconFont: [], fonts: { Calibri: 900 }, sizes: { 11: 900 }, links: [] };
// Builds a CV from plain text: "# " marks a bold heading, "- " a bullet.
const cv = (text, layout = {}) => ({ kind: "docx", pages: 1, layout: { ...structuredClone(empty), ...layout }, lines: text.trim().split("\n").map((t, i) => ({ text: t.trim().replace(/^# /, "").replace(/^- /, "• "), part: "body", page: 1, bullet: /^\s*- /.test(t), bold: /^\s*# /.test(t), size: /^\s*# /.test(t) ? 13 : 11, style: "", group: i + 1 })) });
const ids = (c, file) => checkCv(c, file, now).findings.map(f => f.id), find = (c, id) => checkCv(c, {}, now).findings.find(f => f.id === id), marked = (c, id) => find(c, id).marks.map(m => c.lines[m.line].text.slice(m.start, m.end));

const GOOD = `Nadia Karim
Dhaka, Bangladesh | +880 1700 000000 | nadia.karim@example.com | linkedin.com/in/nadia-example
# Experience
Senior Developer, Example Pay Ltd. Mar 2024 – Present
- Led a team of 4 developers that moved 12 services to the cloud in one year
- Cut failed payments by 18% with automatic retries and clearer error messages
- Wrote the guide that 3 other teams now use when something breaks at night
Developer, Sample Delivery Ltd. Jun 2021 – Feb 2024
- Built the order tracking service that handles 40,000 requests every single day
- Reduced report time from 9 minutes to 40 seconds by changing two database tables
# Education
BSc in Computer Science and Engineering, Example University, 2020
# Skills
Python, Go, PostgreSQL, Docker, testing, documentation, public speaking, teaching new colleagues, planning releases and working with product and support teams across three offices
Also used at work: Redis, Kafka, Linux, Git, Grafana, Terraform, REST services, message queues, load testing, database tuning, code review, security basics, cost control and incident response`;

test("a good CV gets no findings", () => assert.deepEqual(ids(cv(GOOD), { name: "Nadia_Karim_CV.docx", size: 30000 }), []));

test("the strong sample is clean, and the weak sample shows its planted problems", async () => {
  const strong = await readDocx(await readFile("public/samples/strong-cv.docx"), JSZip);
  assert.deepEqual(ids(strong, { name: "strong-cv.docx", size: 37000 }), []);
  const weak = await readPdf(new Uint8Array(await readFile("test/files/weak-cv.pdf")), pdfjs, { verbosity: 0 }), got = ids(weak, { name: "weak-cv.pdf", size: 4000 });
  for (const id of ["spaced", "columns", "pictures", "noexperience", "noskills", "headings", "datestyle", "weak"]) assert.ok(got.includes(id), id);
  assert.equal(checkCv(weak, {}, now).findings.find(f => f.id === "columns").level, "red");
});

test("every source used by a check exists and has a link", async () => {
  const code = await readFile("src/engine/checks.js", "utf8");
  const lists = [...code.matchAll(/\[(?:"[a-zA-Z]+"(?:, )?)+\]/g)].map(m => JSON.parse(m[0])).filter(a => a.some(k => SOURCES[k]));
  assert.ok(lists.length > 20);
  for (const k of lists.flat()) assert.ok(SOURCES[k], k);
  for (const s of Object.values(SOURCES)) assert.ok(s.url.startsWith("https://") && s.says && s.checked);
});

test("section names", () => {
  const is = { "WORK EXPERIENCE:": "experience", "Professional Experience": "experience", "Employment History": "experience", "Educational Qualification": "education", "Technical Skills": "skills", "Skills & Tools": "skills", "Languages and Interests": "languages", "Academic Projects": "projects", "Career Objective": "summary", "Training & Certifications": "certifications", "E D U C A T I O N": "education", "References": "references" };
  for (const [t, k] of Object.entries(is)) assert.equal(headingKind(t), k, t);
  for (const t of ["My Journey", "Software Engineer", "Example University", "5 years experience", "nadia@example.com", "Experience with Python and teams in five countries around the world"]) assert.equal(headingKind(t), null, t);
});

test("dates: styles, ranges, gaps, order and impossible dates", () => {
  const l = t => cv(t).lines, one = t => findDates(l(t)).map(d => [d.style, d.y, d.m]);
  assert.deepEqual(one("Jun 2020 – Present"), [["short month", 2020, 6]]);
  assert.deepEqual(one("January 2018-March 2020"), [["full month", 2018, 1], ["full month", 2020, 3]]);
  assert.deepEqual(one("05/2019 - 08/2020"), [["number", 2019, 5], ["number", 2020, 8]]);
  assert.deepEqual(one("2019/06 and Summer 2021 and Jan '22"), [["year first", 2019, 6], ["season", 2021, null], ["two-digit year", 2022, 1]]);
  assert.deepEqual(one("Date of Birth: 12/03/1998"), []);
  const r = findRanges(l("Jan 2019 to Mar 2020"), findDates(l("Jan 2019 to Mar 2020")), now); assert.equal(r.length, 1); assert.equal(r[0].b - r[0].a, 14);
  assert.ok(!ids(cv(GOOD)).includes("gap"));
  assert.match(find(cv(GOOD.replace("Feb 2024", "Feb 2023")), "gap").title, /12 months/);
  assert.ok(ids(cv(GOOD.replace("Jun 2021 – Feb 2024", "Jun 2024 – Feb 2021"))).includes("dateerror"));
  assert.ok(ids(cv(GOOD.replace("Mar 2024 – Present", "Jun 2018 – Feb 2020"))).includes("order"));
  assert.ok(ids(cv(GOOD.replace("Jun 2021 – Feb 2024", "06/2021 – 02/2024"))).includes("datemix"));
});

test("contact details", () => {
  const c = t => contact(cv(t).lines, empty);
  assert.equal(c("RAFI SAMPLE\nMobile: 01700-000000").phones[0].text, "01700-000000"); assert.equal(c("CURRICULUM VITAE\nRafi Sample").name.text, "Rafi Sample");
  assert.equal(c("Rafi Sample Email: a@example.com").name.text, "Rafi Sample"); assert.equal(c("Example University 2016 - 2020").phones.length, 0); assert.equal(c("NID: 1234567890123").phones.length, 0);
  assert.ok(ids(cv(GOOD.replace(" | nadia.karim@example.com", ""))).includes("email"));
  assert.ok(ids(cv(GOOD.replace("linkedin.com/in/nadia-example", "LinkedIn"), { links: [{ url: "https://linkedin.com/in/x", text: "LinkedIn" }] })).includes("barelinks"));
});

test("private and personal details", () => {
  const c = cv(GOOD + "\nNID No: 1234567890123\nReligion: Islam\nDate of Birth: 12/03/1998");
  assert.equal(find(c, "idnumber").level, "red"); assert.equal(marked(c, "personal").length, 2);
});

test("wording", () => {
  const c = cv(GOOD.replace("Led a team", "Responsible for a team").replace("Python, Go", "Javascript, Go, managment") + "\nI am a hard-working person and my phone is new\nReferences available upon request");
  assert.deepEqual(marked(c, "weak"), ["Responsible for"]); assert.deepEqual(marked(c, "pronouns"), ["I", "my"]); assert.deepEqual(marked(c, "cliche"), ["hard-working"]);
  assert.deepEqual(marked(c, "spelling").sort(), ["Javascript", "managment"]); assert.ok(find(c, "references"));
  assert.ok(!ids(cv(GOOD + "\nPhysics I and Calculus I\nWorked at github.com/example")).some(i => ["pronouns", "spelling"].includes(i)));
});

test("layout facts become findings", () => {
  const has = (l, id, file) => assert.ok(ids(cv(GOOD, l), file).includes(id), id);
  has({ tables: 1 }, "tables"); has({ textboxes: 2 }, "textbox"); has({ tracked: 1 }, "tracked"); has({ hidden: ["Python"] }, "hidden"); has({ pictures: 1 }, "pictures"); has({ pageNumbers: true }, "pagenumbers"); has({ sizes: { 8: 900 } }, "fontsize");
  has({}, "size", { name: "a b.docx", size: 3e6 }); has({}, "filename", { name: "CV final (2).docx", size: 100 });
  const h = cv(GOOD); h.lines[1].part = "header"; assert.equal(find(h, "header").level, "red");
});

test("scans, other languages and broken files", async () => {
  assert.deepEqual(ids({ ...cv("x"), kind: "pdf" }), ["scan"]);
  assert.ok(ids(cv("রাফি স্যাম্পল\nrafi@example.com 01700000000\nশিক্ষাগত যোগ্যতা\nবিএসসি ইন কম্পিউটার সায়েন্স, উদাহরণ বিশ্ববিদ্যালয়, ২০২০")).includes("language"));
  await assert.rejects(readDocx(Buffer.from("no"), JSZip), CvError);
  await assert.rejects(readPdf(new Uint8Array(Buffer.from("no")), pdfjs, { verbosity: 0 }), CvError);
});

test("DOCX: deleted text stays out, fallback copies aren't read twice, and only headers in use count", async () => {
  const z = new JSZip(), ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';
  const p = t => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
  z.file("word/document.xml", `<w:document ${ns}><w:body>${p("Hello")}<w:p><w:del><w:r><w:delText>secret</w:delText></w:r></w:del><w:r><mc:AlternateContent><mc:Choice><w:txbxContent>${p("In a box")}</w:txbxContent></mc:Choice><mc:Fallback><w:txbxContent>${p("In a box")}</w:txbxContent></mc:Fallback></mc:AlternateContent></w:r></w:p><w:sectPr><w:headerReference r:id="r1"/></w:sectPr></w:body></w:document>`);
  z.file("word/_rels/document.xml.rels", '<Relationships><Relationship Id="r1" Target="header1.xml"/><Relationship Id="r2" Target="header2.xml"/></Relationships>');
  z.file("word/header1.xml", `<w:hdr ${ns}>${p("Top")}</w:hdr>`); z.file("word/header2.xml", `<w:hdr ${ns}>${p("Unused")}</w:hdr>`);
  const r = await readDocx(await z.generateAsync({ type: "nodebuffer" }), JSZip);
  assert.deepEqual(r.lines.map(l => [l.part, l.text]), [["header", "Top"], ["body", "Hello"], ["textbox", "In a box"]]); assert.equal(r.layout.textboxes, 1); assert.equal(r.layout.tracked, 1);
});

test("link checker", async () => {
  const get = status => async (u, { onHop }) => { await onHop(new URL(u)); return { status }; };
  assert.equal((await checkLink("https://a.example.com", get(200))).status, "opens"); assert.equal((await checkLink("https://a.example.com", get(404))).status, "broken"); assert.equal((await checkLink("https://a.example.com", get(403))).status, "unsure");
  assert.equal((await checkLink("https://www.linkedin.com/in/x", async () => assert.fail("fetched"))).status, "skipped");
  assert.equal((await checkLink("http://127.0.0.1/")).status, "broken");
  assert.equal((await checkLink("https://a.example.com", async () => { throw new PageError("too_big", ""); })).status, "opens");
});
