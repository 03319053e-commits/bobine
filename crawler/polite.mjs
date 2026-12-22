// Fetching with manners: robots.txt first, one request at a time per host with a
// pause in between, and no second try once a host asks us to slow down.
export const AGENT = 'BobineCrawler/1.0 (+https://github.com/03319053e-commits/bobine)';
const NAME = 'bobinecrawler';
const PAUSE = 1500;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** robots.txt → rules that apply to us (RFC 9309: longest match wins, allow beats a tie). */
export function parseRobots(text, agent = NAME) {
  const groups = []; let cur = null; let open = false;
  for (const raw of text.split(/\r?\n/)) {
    const m = /^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i.exec(raw.replace(/#.*$/, ''));
    if (!m) continue;
    const key = m[1].toLowerCase(); const val = m[2];
    if (key === 'user-agent') { if (!open) { cur = { agents: [], rules: [], delay: 0 }; groups.push(cur); open = true; } cur.agents.push(val.toLowerCase()); continue; }
    open = false;
    if (!cur) continue;
    if ((key === 'allow' || key === 'disallow') && val) cur.rules.push({ allow: key === 'allow', path: val });
    if (key === 'crawl-delay') cur.delay = Number(val) || 0;
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && agent.includes(a)));
  const use = mine.length ? mine : groups.filter((g) => g.agents.includes('*'));
  return { rules: use.flatMap((g) => g.rules), delay: Math.max(0, ...use.map((g) => g.delay)) };
}
export function allowed({ rules }, path) {
  let best = null;
  for (const r of rules) {
    const re = new RegExp(`^${r.path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')}`);
    if (re.test(path) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r;
  }
  return !best || best.allow;
}

const hosts = new Map();
function hostOf(url) {
  const { origin } = new URL(url);
  if (!hosts.has(origin)) hosts.set(origin, { chain: Promise.resolve(), robots: null, closed: null });
  return hosts.get(origin);
}

async function raw(url, opt = {}) {
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 20000);
  try { return await fetch(url, { redirect: 'follow', ...opt, headers: { 'user-agent': AGENT, ...(opt.headers || {}) }, signal: ctrl.signal }); } finally { clearTimeout(timer); }
}

async function robotsFor(url, h) {
  if (h.robots) return h.robots;
  try {
    const r = await raw(new URL('/robots.txt', url));
    if (r.status === 429 || r.status >= 500) h.robots = { rules: [{ allow: false, path: '/' }], delay: 0 }; // can't ask, so don't
    else h.robots = r.ok && !/html/i.test(r.headers.get('content-type') || '') ? parseRobots((await r.text()).slice(0, 5e5)) : { rules: [], delay: 0 };
    await sleep(400);
  } catch { h.robots = { rules: [{ allow: false, path: '/' }], delay: 0 }; }
  return h.robots;
}

/** Fetch one page, politely. Throws when we aren't welcome. */
export function get(url, opt = {}) {
  const h = hostOf(url);
  const run = h.chain.then(async () => {
    if (h.closed) throw new Error(h.closed);
    const robots = await robotsFor(url, h);
    const u = new URL(url);
    if (!allowed(robots, u.pathname + u.search)) throw new Error('disallowed by robots.txt');
    if (robots.delay > 20) { h.closed = 'crawl-delay too long'; throw new Error(h.closed); }
    try {
      const res = await raw(url, opt);
      if (res.status === 429 || res.status === 503) { h.closed = `asked to slow down (${res.status})`; throw new Error(h.closed); }
      if (!res.ok && res.status !== 206) throw new Error(`HTTP ${res.status}`);
      if (opt.head) { await res.body?.cancel(); return res; }
      const text = await res.text();
      return { url: res.url, text, headers: res.headers };
    } finally { await sleep(Math.max(PAUSE, robots.delay * 1000)); }
  });
  h.chain = run.catch(() => {});
  return run;
}

export async function pool(items, size, fn) {
  let i = 0; const out = [];
  await Promise.all(Array.from({ length: size }, async () => { for (;;) { const k = i++; if (k >= items.length) return; try { out[k] = await fn(items[k], k); } catch (e) { out[k] = { error: e.message }; } } }));
  return out;
}
