// The application list, kept in this browser only, and calendar files for deadlines.
export const STATUS = ["Saved", "Applied", "Interview", "Closed"];
const KEY = "cv-verdict-jobs", text = (v, n = 200) => (typeof v === "string" ? v.slice(0, n) : ""), isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d || "") && !isNaN(Date.parse(d));
const tidy = j => ({ id: text(j.id, 40) || crypto.randomUUID(), title: text(j.title) || "Job without a title", company: text(j.company), location: text(j.location), url: /^https?:\/\//i.test(j.url || "") ? text(j.url, 2000) : "", deadline: isDay(j.deadline) ? j.deadline : "", status: STATUS.includes(j.status) ? j.status : "Saved", note: text(j.note, 1000), match: text(j.match, 40), added: isDay(j.added) ? j.added : today() });
export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function parse(raw) { try { const d = JSON.parse(raw), list = Array.isArray(d) ? d : d?.jobs; return Array.isArray(list) ? list.filter(j => j && typeof j === "object").slice(0, 500).map(tidy) : null; } catch { return null; } }
export const load = () => { try { return parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
export const store = jobs => { try { localStorage.setItem(KEY, JSON.stringify(jobs)); return true; } catch { return false; } };
export const newJob = j => tidy({ ...j, id: "", added: today() });
export const daysLeft = (d, now = new Date()) => (isDay(d) ? Math.round((Date.parse(d) - Date.parse(today(now))) / 864e5) : null);

const next = d => new Date(Date.parse(d) + 864e5).toISOString().slice(0, 10).replace(/-/g, "");
const line = s => { const b = [...s], out = []; let cur = "", n = 0; for (const c of b) { const w = new TextEncoder().encode(c).length; if (n + w > 73) { out.push(cur); cur = " "; n = 1; } cur += c; n += w; } return [...out, cur].join("\r\n"); }; // calendar files allow 75 bytes a line
const safe = s => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/([,;])/g, "\\$1");
export function calendar(j, now = new Date()) { // an all-day event, with a reminder at 9:00 the day before
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//CV Verdict//EN", "BEGIN:VEVENT", `UID:${j.id}@cvverdict`, `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d+/g, "")}`, `DTSTART;VALUE=DATE:${j.deadline.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${next(j.deadline)}`,
    `SUMMARY:${safe(`Last day to apply: ${j.title}${j.company ? ", " + j.company : ""}`)}`, ...(j.url ? [`DESCRIPTION:${safe(j.url)}`, `URL:${j.url}`] : []), "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Job deadline tomorrow", "TRIGGER:-PT15H", "END:VALARM", "END:VEVENT", "END:VCALENDAR", ""].map(line).join("\r\n");
}
export const googleLink = j => "https://calendar.google.com/calendar/render?" + new URLSearchParams({ action: "TEMPLATE", text: `Last day to apply: ${j.title}${j.company ? ", " + j.company : ""}`, dates: `${j.deadline.replace(/-/g, "")}/${next(j.deadline)}`, details: j.url });
