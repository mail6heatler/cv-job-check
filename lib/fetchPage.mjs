// Fetches one public page for a user. Refuses private addresses, follows few redirects, caps size and time.
import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import net from "node:net";
import zlib from "node:zlib";

export const AGENT = "CVJobCheck/0.1 (reads one job page when a user asks)";
const MAX_BYTES = 4_000_000;
const TIMEOUT_MS = 12_000;

const blocked = new net.BlockList();
for (const [ip, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 4], ["240.0.0.0", 4]])
  blocked.addSubnet(ip, bits, "ipv4");

// IPv6: only ordinary global addresses (2000::/3) are allowed, minus the ranges that can wrap an IPv4 address.
export function isPrivate(ip) {
  if (net.isIPv4(ip)) return blocked.check(ip, "ipv4");
  return !/^[23]/.test(ip) || /^(2001:0?:|2001::|2002:|2001:0?db8:)/i.test(ip);
}

export class PageError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

export function checkUrl(raw, banned = isPrivate) {
  let u;
  try { u = new URL(raw); } catch { throw new PageError("bad_link", "That doesn't look like a full web link."); }
  if (!/^https?:$/.test(u.protocol)) throw new PageError("bad_link", "Only http and https links work.");
  if (u.username || u.password) throw new PageError("bad_link", "Links with a login inside aren't accepted.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host) ? banned(host) : (banned("127.0.0.1") && !host.includes(".")))
    throw new PageError("bad_link", "That address isn't a public website.");
  if (banned("127.0.0.1") && u.port) throw new PageError("bad_link", "Links with a custom port aren't accepted.");
  return u;
}

function once(u, headers, banned, max) {
  return new Promise((resolve, reject) => {
    const lookup = (host, opts, cb) => dns.lookup(host, { ...opts, all: true }, (err, list) => {
      if (err) return cb(err);
      if (list.some(a => banned(a.address))) return cb(new PageError("bad_link", "That address isn't a public website."));
      opts.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
    });
    const req = (u.protocol === "https:" ? https : http).request(u, { lookup, headers }, res => {
      const unzip = { gzip: zlib.createGunzip, br: zlib.createBrotliDecompress, deflate: zlib.createInflate }[res.headers["content-encoding"]];
      const body = unzip ? res.pipe(unzip()) : res;
      const parts = []; let size = 0;
      body.on("data", d => {
        size += d.length;
        if (size > max) { req.destroy(); reject(new PageError("too_big", "That page is too large to read.")); }
        else parts.push(d);
      });
      body.on("end", () => { clearTimeout(timer); resolve({ status: res.statusCode, headers: res.headers, buffer: Buffer.concat(parts) }); });
      body.on("error", reject); res.on("error", reject);
    });
    const timer = setTimeout(() => { req.destroy(); reject(new PageError("timeout", "The site took too long to answer.")); }, TIMEOUT_MS);
    req.on("error", e => {
      clearTimeout(timer);
      reject(e instanceof PageError ? e : new PageError("unreachable", e.code === "ENOTFOUND" ? "That website doesn't exist." : "The site could not be reached."));
    });
    req.end();
  });
}

export async function fetchPage(raw, { accept = "text/html,application/xhtml+xml", banned = isPrivate, max = MAX_BYTES, onHop } = {}) {
  let u = checkUrl(raw, banned);
  for (let hop = 0; hop < 6; hop++) {
    if (onHop) await onHop(u);
    const r = await once(u, { "user-agent": AGENT, accept, "accept-language": "en,bn;q=0.7", "accept-encoding": "gzip, br, deflate" }, banned, max);
    if (r.status >= 300 && r.status < 400 && r.headers.location) { u = checkUrl(new URL(r.headers.location, u).href, banned); continue; }
    const head = r.buffer.subarray(0, 2048).toString("latin1");
    const charset = (/charset=["']?([\w-]+)/i.exec(r.headers["content-type"] || "") || /charset=["']?([\w-]+)/i.exec(head) || [])[1] || "utf-8";
    let text;
    try { text = new TextDecoder(charset).decode(r.buffer); } catch { text = r.buffer.toString("utf8"); }
    return { status: r.status, url: u.href, type: r.headers["content-type"] || "", text };
  }
  throw new PageError("unreachable", "The link redirects too many times.");
}
