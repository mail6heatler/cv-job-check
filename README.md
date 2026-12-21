# CV Verdict

A free online tool, in progress, with two features:

1. Add a CV and a job link, and get a verdict on applying.
2. Add a CV, and check its quality and how well an ATS can read it.

Built so far: the job link reader and a page to test it. LinkedIn, and any site whose robots.txt says no, is never fetched; the user pastes the job text instead.

## Files

- `public/`: the page and its icon
- `api/job.mjs`: the server address the page calls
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
Run the site on your own computer: `npx vercel dev`.
