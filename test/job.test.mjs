import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import zlib from "node:zlib";
import { readLink, readText } from "../lib/readJob.mjs";
import { robotsAllow } from "../lib/htmlPage.mjs";
import { toText, findRequirements } from "../lib/text.mjs";
import { fetchPage, checkUrl, isPrivate } from "../lib/fetchPage.mjs";

const lorem = "You will build and run services used by many teams, and you will write clear documents about them. ".repeat(5);
// A pretend web: { url: body | [status, body, type] }
const web = pages => async (url, { onHop } = {}) => {
  if (onHop) await onHop(new URL(url));
  const p = pages[url];
  if (p === undefined) return { status: 404, url, type: "text/html", text: "" };
  const [status, body, type = "text/html"] = Array.isArray(p) ? p : [200, p];
  return { status, url, type, text: typeof body === "string" ? body : JSON.stringify(body) };
};

test("Greenhouse feed, both address styles", async () => {
  const api = { title: "Data Engineer", company_name: "Acme", location: { name: "Dhaka" }, first_published: "2026-12-01T10:00:00-05:00", application_deadline: null,
    content: "&lt;p&gt;" + lorem + "&lt;/p&gt;&lt;p&gt;&lt;strong&gt;Requirements&lt;/strong&gt;&lt;/p&gt;&lt;ul&gt;&lt;li&gt;3 years of Python &amp;amp; SQL&lt;/li&gt;&lt;li&gt;&lt;p&gt;Good English&lt;/p&gt;&lt;/li&gt;&lt;/ul&gt;&lt;h3&gt;Benefits&lt;/h3&gt;&lt;ul&gt;&lt;li&gt;Free lunch&lt;/li&gt;&lt;/ul&gt;" };
  const get = web({ "https://boards-api.greenhouse.io/v1/boards/acme/jobs/123": api });
  for (const link of ["https://boards.greenhouse.io/acme/jobs/123?gh_src=x", "job-boards.greenhouse.io/acme/jobs/123", "https://boards.greenhouse.io/embed/job_app?for=acme&token=123"]) {
    const r = await readLink(link, get);
    assert.equal(r.status, "read"); assert.equal(r.job.title, "Data Engineer"); assert.equal(r.job.posted, "2026-12-01");
    assert.deepEqual(r.job.requirements, ["3 years of Python & SQL", "Good English"]);
  }
});

test("a removed Greenhouse job is reported as gone", async () => {
  const r = await readLink("https://boards.greenhouse.io/acme/jobs/9", web({}));
  assert.equal(r.status, "error"); assert.equal(r.reason, "gone");
});

const uuid = "01234567-89ab-cdef-0123-456789abcdef";
test("Lever feed", async () => {
  const r = await readLink(`https://jobs.lever.co/acme/${uuid}/apply`, web({ [`https://api.lever.co/v0/postings/acme/${uuid}`]: { text: "QA Lead", categories: { location: "Remote", commitment: "Full-time" }, workplaceType: "remote",
    createdAt: Date.UTC(2026, 10, 5), description: `<div>${lorem}</div>`, lists: [{ text: "What you'll do", content: "<li>Test things</li>" }, { text: "What you'll need", content: "<li>ISTQB</li><li>Selenium</li>" }], additional: "" } }));
  assert.equal(r.status, "read"); assert.deepEqual(r.job.requirements, ["ISTQB", "Selenium"]); assert.equal(r.job.posted, "2026-11-05");
});

test("Ashby feed picks the right job", async () => {
  const r = await readLink(`https://jobs.ashbyhq.com/acme/${uuid}`, web({ "https://api.ashbyhq.com/posting-api/job-board/acme?includeCompensation=true": { jobs: [{ id: "x", title: "No" }, { id: uuid, title: "Yes", location: "Berlin", descriptionHtml: `<p>${lorem}</p>`, publishedAt: "2026-12-10T00:00:00Z" }] } }));
  assert.equal(r.job.title, "Yes"); assert.equal(r.status, "read"); assert.ok(r.missing.includes("requirements"));
});

test("SmartRecruiters feed", async () => {
  const r = await readLink("https://jobs.smartrecruiters.com/Acme/743999999999999-analyst", web({ "https://api.smartrecruiters.com/v1/companies/Acme/postings/743999999999999": { name: "Analyst", company: { name: "Acme" }, location: { city: "Dhaka", country: "bd" }, jobAd: { sections: { jobDescription: { title: "Job Description", text: lorem }, qualifications: { title: "Qualifications", text: "<ul><li>Excel</li></ul>" } } } } }));
  assert.equal(r.status, "read"); assert.equal(r.job.location, "Dhaka, BD"); assert.deepEqual(r.job.requirements, ["Excel"]);
});

const ld = o => `<html><head><title>x</title><script type="application/ld+json">${JSON.stringify(o)}</script></head><body>hi</body></html>`;
test("JobPosting data inside @graph, with place, pay and a past deadline", async () => {
  const r = await readLink("https://careers.example.com/1", web({ "https://careers.example.com/1": ld({ "@graph": [{ "@type": "WebPage" }, { "@type": ["JobPosting"], title: "Sr. Dev &amp; Lead", hiringOrganization: { name: "Acme" }, validThrough: "2020-01-31T00:00", datePosted: "2020-01-01", employmentType: ["FULL_TIME"],
    jobLocation: { address: { addressLocality: "Dhaka", addressCountry: { name: "BD" } } }, baseSalary: { currency: "BDT", value: { minValue: 80000, maxValue: 120000, unitText: "MONTH" } }, description: `<p>${lorem}</p><p><b>Must-haves:</b></p><ul><li>Go</li></ul>` }] }) }));
  assert.equal(r.status, "read"); assert.equal(r.job.title, "Sr. Dev & Lead"); assert.equal(r.job.location, "Dhaka, BD"); assert.equal(r.job.salary, "BDT 80000 to 120000 per month");
  assert.equal(r.job.closed, true); assert.equal(r.job.deadline, "2020-01-31"); assert.deepEqual(r.job.requirements, ["Go"]);
});

test("escaped description and broken line breaks in the page data still read", async () => {
  const page = `<script type="application/ld+json">{"@type":"JobPosting","title":"Dev","description":"&lt;p&gt;${lorem}\n&lt;/p&gt;&lt;h2&gt;Skills&lt;/h2&gt;&lt;ul&gt;&lt;li&gt;Rust&lt;/li&gt;&lt;/ul&gt;"}</script>`;
  const r = await readLink("https://a.example.com/j", web({ "https://a.example.com/j": page }));
  assert.equal(r.status, "read"); assert.deepEqual(r.job.requirements, ["Rust"]);
});

test("plain page is only 'partial'; script-only and wall pages ask for text", async () => {
  const get = web({ "https://a.example.com/p": `<title>T</title><nav>Menu</nav><h1>Clerk</h1><main><p>${lorem}</p><h2>Education</h2><ul><li>BBA</li></ul><p>Application deadline: 15 January 2030</p></main>`,
    "https://a.example.com/s": `<title>App</title><div id="root"></div>`, "https://a.example.com/w": `<title>Just a moment...</title><p>${lorem}</p>`, "https://a.example.com/f": [403, "no"], "https://a.example.com/pdf": [200, "x", "application/pdf"] });
  const p = await readLink("https://a.example.com/p", get);
  assert.equal(p.status, "partial"); assert.equal(p.job.title, "Clerk"); assert.equal(p.job.deadline, "2030-01-15"); assert.equal(p.job.closed, false); assert.ok(!p.job.description.includes("Menu"));
  for (const x of ["s", "w", "f", "pdf"]) assert.equal((await readLink(`https://a.example.com/${x}`, get)).status, "paste", x);
});

test("LinkedIn is never fetched, even through a redirect; robots.txt is followed", async () => {
  const boom = async () => { throw new Error("fetched"); };
  for (const l of ["https://www.linkedin.com/jobs/view/1", "https://bd.linkedin.com/jobs/view/1", "https://lnkd.in/abc"]) assert.equal((await readLink(l, boom)).reason, "site_rules");
  const hop = async (url, { onHop }) => { await onHop(new URL("https://www.linkedin.com/jobs/view/1")); };
  assert.equal((await readLink("https://t.example.com/x", hop)).reason, "site_rules");
  const r = await readLink("https://b.example.com/viewjob?x=1", web({ "https://b.example.com/robots.txt": [200, "User-agent: *\nDisallow: /viewjob?", "text/plain"], "https://b.example.com/viewjob?x=1": ld({ "@type": "JobPosting", title: "x", description: lorem }) }));
  assert.equal(r.reason, "site_rules");
});

test("robots.txt rules", () => {
  assert.equal(robotsAllow("User-agent: a\nUser-agent: *\nDisallow: /jobs\nAllow: /jobs/open", "/jobs/open/1"), true);
  assert.equal(robotsAllow("User-agent: *\nDisallow: /", "/x"), false);
  assert.equal(robotsAllow("User-agent: *\nDisallow:", "/x"), true);
  assert.equal(robotsAllow("User-agent: *\nDisallow: /*.pdf$", "/a.pdf"), false);
  assert.equal(robotsAllow("User-agent: *\nDisallow: /*.pdf$", "/a.pdfx"), true);
  assert.equal(robotsAllow("User-agent: Googlebot\nDisallow: /", "/x"), true);
});

test("private and odd addresses are refused", async () => {
  for (const l of ["http://127.0.0.1/", "http://169.254.169.254/latest", "http://[::1]/", "http://[::ffff:10.0.0.1]/", "http://localhost/", "http://2130706433/", "http://0x7f.1/", "ftp://a.com", "https://a:b@a.com", "https://a.com:8080/", "nonsense"])
    assert.throws(() => checkUrl(l), l);
  assert.ok(isPrivate("fd00::1") && isPrivate("fe80::1") && isPrivate("64:ff9b::a00:1") && isPrivate("2002:7f00:1::") && !isPrivate("2606:4700::1111") && !isPrivate("1.1.1.1"));
  assert.equal((await readLink("http://127.0.0.1/")).reason, "bad_link");
});

test("real fetch: redirect, gzip, charset, and a name that resolves to a private address", async () => {
  const s = http.createServer((q, r) => {
    if (q.url === "/a") { r.writeHead(302, { location: "/b" }); return r.end(); }
    if (q.url === "/loop") { r.writeHead(302, { location: "/loop" }); return r.end(); }
    if (q.url === "/big") { r.writeHead(200); return r.end(Buffer.alloc(5e6)); }
    r.writeHead(200, { "content-type": "text/html; charset=iso-8859-1", "content-encoding": "gzip" }); r.end(zlib.gzipSync(Buffer.from("caf\xe9", "latin1")));
  });
  await new Promise(ok => s.listen(0, "127.0.0.1", ok));
  const base = `http://127.0.0.1:${s.address().port}`, open = { banned: () => false };
  assert.equal((await fetchPage(base + "/a", open)).text, "café");
  await assert.rejects(fetchPage(base + "/loop", open), { code: "unreachable" });
  await assert.rejects(fetchPage(base + "/big", open), { code: "too_big" });
  s.close();
});

test("pasted text", () => {
  const r = readText("Junior Accountant\nABC Ltd\n\nRequirements:\n• BBA in Accounting\n• 1 year experience\n\nBenefits:\n• Bonus\nApplication Deadline: Jan 5, 2030");
  assert.equal(r.job.title, "Junior Accountant"); assert.deepEqual(r.job.requirements, ["BBA in Accounting", "1 year experience"]); assert.equal(r.job.deadline, "2030-01-05");
});

test("text conversion", () => {
  assert.equal(toText("<p>A</p><ul><li><p>One</p></li><li>Two</li></ul><p><b>Who you are</b></p>x"), "A\n\n- One\n\n- Two\n\n## Who you are\nx");
  assert.deepEqual(findRequirements("## Experience\nTwo years in sales.\n## Pay\nGood"), ["Two years in sales."]);
});

test("hidden data that leaves things out is completed from the visible page", async () => {
  const data = { "@type": "JobPosting", title: "Full Stack Engineer", hiringOrganization: "Acme", datePosted: "2029-12-12T18:00:00.000Z", validThrough: "2030-01-11T18:00:00.000Z", jobLocation: { address: { addressLocality: "Dhaka", addressCountry: "BD" } },
    description: `<p><b>Frontend Development & User Experience</b></p><p>✓ Build pages</p><p>${lorem}</p>` };
  const body = `<main><h1>Full Stack Engineer</h1><div><span>Application Deadline</span></div><div>12 Jan 2030</div><div>Experience</div><div>5-10 years</div><div>Age</div><div>25 to 40 years</div><div>Salary</div><div>Negotiable</div><div>${lorem}</div></main><div class="related-jobs">Deadline: 1 Jan 2020</div>`;
  const r = await readLink("https://jobs.example.com/x", web({ "https://jobs.example.com/x": `<script type="application/ld+json">${JSON.stringify(data)}</script>${body}` }));
  assert.equal(r.job.deadline, "2030-01-12"); assert.equal(r.job.posted, "2029-12-13");
  assert.deepEqual(r.job.requirements, ["Experience: 5-10 years", "Age: 25 to 40 years"]);
  assert.equal(r.job.description.split("You will build and run").length, lorem.split("You will build and run").length);
});

test("a visible past deadline marks the job closed even when the hidden data has none", async () => {
  const r = await readLink("https://jobs.example.com/y", web({ "https://jobs.example.com/y": `<script type="application/ld+json">${JSON.stringify({ "@type": "JobPosting", title: "Dev", description: lorem })}</script><main>${lorem}<li>Submit your application before the deadline: March 28, 2026</li></main>` }));
  assert.equal(r.job.deadline, "2026-03-28"); assert.equal(r.job.closed, true);
});

test("Workday reads the page's own data, and still follows robots.txt", async () => {
  const at = "https://acme.wd5.myworkdayjobs.com", d = { jobPostingInfo: { title: "Engineer", location: "Pune", startDate: "2026-12-16", timeType: "Full time", jobDescription: `<p>${lorem}</p><p><b>Position Requirements:</b></p><ul><li>C++</li></ul>` }, hiringOrganization: { name: "Acme" } };
  const pages = { [`${at}/wday/cxs/acme/Careers/job/Pune/Engineer_R1`]: d };
  for (const l of ["/en-US/Careers/job/Pune/Engineer_R1", "/Careers/job/Pune/Engineer_R1/apply/autofillWithResume"]) {
    const r = await readLink(at + l, web(pages)); assert.equal(r.status, "read"); assert.equal(r.job.company, "Acme"); assert.deepEqual(r.job.requirements, ["C++"]);
  }
  assert.equal((await readLink(at + "/Careers/job/Pune/Engineer_R1", web({ ...pages, [`${at}/robots.txt`]: [200, "User-agent: *\nDisallow: /wday/", "text/plain"] }))).reason, "site_rules");
});

test("headings: user experience is not a requirement, softer wording is", () => {
  assert.deepEqual(findRequirements("## Frontend & User Experience\n- Build UI\n## We'd love it if you also had:\n- AWS\n#LI-Remote\n## Good to have\n- Go"), ["AWS", "Go"]);
});

test("pasted text with bare headings and no colons", () => {
  assert.deepEqual(readText("Accounts Officer\nRequirements\nBBA in Accounting\nGood Excel skills\nSalary\nNegotiable\nExperience\n2 to 3 years\nJob Location\nDhaka").job.requirements, ["BBA in Accounting", "Good Excel skills", "Experience: 2 to 3 years"]);
});

test("zero pay, 'None' places and long country lists are tidied", async () => {
  const mk = o => ld({ "@type": "JobPosting", title: "Dev", description: lorem, ...o }), at = "https://a.example.com/";
  const get = web({ [at + 1]: mk({ jobLocationType: "TELECOMMUTE", applicantLocationRequirements: Array.from({ length: 200 }, (_, i) => ({ name: "C" + i })), baseSalary: { currency: "USD", value: { minValue: 0, maxValue: "0", unitText: "YEAR" } } }),
    [at + 2]: mk({ jobLocation: { address: { addressLocality: "Banani", addressRegion: "None", addressCountry: "Dhaka" } }, baseSalary: { currency: "BDT", value: { value: 50000, unitText: "MONTH" } } }) });
  const a = (await readLink(at + 1, get)).job, b = (await readLink(at + 2, get)).job;
  assert.equal(a.location, "Remote (from 200 countries)"); assert.equal(a.salary, null);
  assert.equal(b.location, "Banani, Dhaka"); assert.equal(b.salary, "BDT 50000 per month");
});

test("text after a bullet list isn't a requirement", () => {
  assert.deepEqual(findRequirements("The ideal candidate:\n- 1 year of Go\n- Likes users\nTry our demo.\nTotal Rewards"), ["1 year of Go", "Likes users"]);
});
