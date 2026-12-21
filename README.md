# CV Verdict

See a CV the way software sees it, fix it with one click, and compare it with a job post.

Live (locked for now): https://cvverdict.vercel.app

## What it does

- **My CV**: opens a Word file or PDF, shows the real page, and marks problems with colour boxes in three levels: Fix first, Risky and Polish. 45 checks, most of them linked to a source. Fixes change the real Word file, so your design stays. The score starts at 100 and each problem takes points away. It is our own score, not one that employers see.
- **Clean look**: moves the text of any CV, PDF included, into one of three simple one-column designs.
- **Country rules**: Bangladesh, United States, United Kingdom or other. Advice on photos, private details and references changes to match.
- **Job match**: reads a job post from a link or pasted text and lights up its skills on the CV. No AI: it looks for words from a list of about 400 skills.
- **My jobs**: a board for applications, with deadlines, calendar files and a backup.
- **Download**: the fixed Word file, or a PDF through the browser's print window.

## Privacy

The CV is read, changed and saved inside the browser. It is never uploaded. Only two things go to our server: a job link or job text you give it, and the web addresses in a CV if you press the test button. The security rules in `vercel.json` stop the page from contacting any other site. The job list stays in the browser's own storage.

## Run it

```
npm install
npm run dev     # http://localhost:3000, with the same security rules as the live site
npm test
node scripts/try.mjs my-cv.docx BD fixed.docx   # run every fix from the command line
```

## Where things are

| Path | What |
| --- | --- |
| `src/engine/read.js` | Reads PDF and Word. Every letter remembers where it came from. |
| `src/engine/word.js`, `edit.js` | An open Word file, and the changes made to it |
| `src/engine/checks.js`, `sources.js` | The checks, country rules and where each one comes from |
| `src/engine/fix.js` | The score, and what can be fixed with one click |
| `src/engine/template.js` | The clean looks |
| `src/engine/match.js`, `skills.js` | Job match |
| `src/engine/jobs.js` | Saved jobs and calendar files |
| `src/ui/` | The page: React and Motion |
| `api/`, `lib/` | The job link reader and the link test (Vercel functions) |

## Known limits

- The wording, date and section checks work in English only.
- Old `.doc` files aren't supported, and scanned CVs can't be repaired.
- Clean looks leave photos out.
- The Word preview is close to Word but not exact. The downloaded file is the real one.
- LinkedIn, Indeed and Bdjobs.com don't allow automatic reading, so their job text has to be pasted.

Built with docx-preview, PDF.js, JSZip, React and Motion. Licenses are copied to `/vendor/licenses/` in the build.
