# CV Verdict

A free online tool, in progress, with two features:

1. Add a CV and a job link, and get a verdict on applying.
2. Add a CV, and check its quality and how well an ATS can read it.

Built so far: the CV check and the job link reader. Next: the verdict.

The CV is read inside the browser and never sent to a server. The page may only talk to its own site (see the security header in `vercel.json`). If the user asks to test the links in a CV, only those web addresses are sent. LinkedIn, and any site whose robots.txt says no, is never fetched; the user pastes the job text instead.

## Files

- `public/index.html`, `public/app.js`: the CV check page
- `public/cv/read.js`: reads a PDF or DOCX, as text and layout facts
- `public/cv/checks.js`: the rules that turn those into findings
- `public/cv/sources.js`: where each rule comes from, and when that page was last read
- `public/job.html`, `public/job.js`: the job link page
- `api/links.mjs`: says whether the links in a CV open
- `scripts/vendor.mjs`: copies the PDF and DOCX libraries into the site
- `api/job.mjs`: reads a job link for the job page
- `lib/readJob.mjs`: decides how to read a link
- `lib/feeds.mjs`: Greenhouse, Lever, Ashby, SmartRecruiters and Workday
- `lib/htmlPage.mjs`: every other job page, plus robots.txt rules
- `lib/text.mjs`: requirements, deadlines and dates
- `lib/fetchPage.mjs`: fetches a page safely (no private addresses, size and time limits)
- `test/`: tests with sample pages

## Deploys

Vercel builds every push. `main` goes to https://cvverdict.vercel.app and other branches get their own preview link.

## Run it

Run the tests: `npm install`, then `npm test`.
Run the site on your own computer: `npm run dev`, then open http://localhost:3000.

## Adding a rule

1. Find a real source and add it to `sources.js` with a short summary in your own words.
2. Add the check to `checks.js` with a level, the reason and a fix.
3. Add a test with one CV that should trigger it and one that should not.

## Libraries

PDF.js (Apache 2.0), JSZip (MIT) and Cheerio (MIT).
