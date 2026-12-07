// Shared helpers: New York time, NYSE calendar, state file, market data, GitHub API.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REPO = process.env.GITHUB_REPOSITORY || 'ZeroxUchiha/ZeroxUchiha';
export const OWNER = REPO.split('/')[0];
export const STATE_FILE = path.join(ROOT, 'data', 'state.json');

export const INDEX = { symbol: '^NDX', name: 'Nasdaq 100', short: 'NDX' };
export const CUTOFF = { h: 9, m: 30 };   // calls lock at the opening bell
export const SETTLE = { h: 16, m: 10 };  // score once the close is in

// ---------- time (America/New_York) ----------
export function now() {
  return process.env.NOW ? new Date(process.env.NOW) : new Date();
}

export function etParts(date = now()) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

export const etToday = (d = now()) => etParts(d).date;

/** true once New York time has reached `dateStr` at hh:mm */
export function reached(dateStr, { h, m }, d = now()) {
  const p = etParts(d);
  return p.date > dateStr || (p.date === dateStr && p.minutes >= h * 60 + m);
}

// ---------- NYSE calendar ----------
const HOLIDAYS = new Set([
  // 2026
  '2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19',
  '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
  // 2027
  '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18',
  '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
  // 2028
  '2028-01-17', '2028-02-21', '2028-04-14', '2028-05-29', '2028-06-19', '2028-07-04',
  '2028-09-04', '2028-11-23', '2028-12-25',
]);

function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function isTradingDay(dateStr) {
  const wd = new Date(`${dateStr}T12:00:00Z`).getUTCDay();
  return wd !== 0 && wd !== 6 && !HOLIDAYS.has(dateStr);
}

export function nextTradingDay(dateStr) {
  let d = addDays(dateStr, 1);
  while (!isTradingDay(d)) d = addDays(d, 1);
  return d;
}

/** The round people should be calling right now: today if before the bell, else the next session. */
export function upcomingRound(d = now()) {
  const today = etToday(d);
  if (isTradingDay(today) && !reached(today, CUTOFF, d)) return today;
  return nextTradingDay(today);
}

export function prettyDate(dateStr) {
  return new Date(`${dateStr}T12:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  });
}

// ---------- state ----------
export function emptyState(d = now()) {
  return {
    round: { date: upcomingRound(d), status: 'open', calls: {} },
    history: [],
    players: {},
    closes: [],
    updated: d.toISOString(),
  };
}

export function loadState() {
  if (!existsSync(STATE_FILE)) return emptyState();
  return JSON.parse(readFileSync(STATE_FILE, 'utf8'));
}

export function saveState(state) {
  state.updated = now().toISOString();
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2) + '\n');
}

// ---------- market data ----------
/** Daily closes of the index, oldest first: [{ date: 'YYYY-MM-DD', close }] */
export async function fetchCloses() {
  if (process.env.MOCK_CLOSES) return finalOnly(JSON.parse(readFileSync(process.env.MOCK_CLOSES, 'utf8')));
  const errors = [];
  try { return finalOnly(await fromYahoo()); } catch (e) { errors.push(`yahoo: ${e.message}`); }
  try { return finalOnly(await fromStooq()); } catch (e) { errors.push(`stooq: ${e.message}`); }
  throw new Error(`no market data (${errors.join('; ')})`);
}

// during the session the feed carries today's live price: keep only finished sessions
function finalOnly(rows) {
  const today = etToday();
  return rows.filter((r) => r.date < today || (r.date === today && reached(today, SETTLE)));
}

async function fromYahoo() {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(INDEX.symbol)}?range=3mo&interval=1d`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (market-call bot)' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const r = (await res.json()).chart.result[0];
  const closes = r.indicators.quote[0].close;
  const out = [];
  r.timestamp.forEach((t, i) => {
    if (closes[i] != null) out.push({ date: etToday(new Date(t * 1000)), close: round2(closes[i]) });
  });
  if (!out.length) throw new Error('empty series');
  return dedupe(out);
}

async function fromStooq() {
  const res = await fetch('https://stooq.com/q/d/l/?s=%5Endx&i=d');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const rows = (await res.text()).trim().split('\n').slice(1).slice(-70);
  const out = rows.map((l) => l.split(',')).filter((c) => c.length >= 5)
    .map((c) => ({ date: c[0], close: round2(Number(c[4])) }))
    .filter((r) => Number.isFinite(r.close));
  if (!out.length) throw new Error('empty series');
  return out;
}

function dedupe(rows) {
  const m = new Map();
  for (const r of rows) m.set(r.date, r);
  return [...m.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export const round2 = (x) => Math.round(x * 100) / 100;

// ---------- GitHub ----------
export async function gh(method, apiPath, body) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    console.log(`[dry-run] ${method} ${apiPath}`, body ? JSON.stringify(body) : '');
    return null;
  }
  const res = await fetch(`https://api.github.com${apiPath}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${apiPath}: HTTP ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

export function callUrl(direction, date) {
  const title = `Call: ${direction} | ${date}`;
  const body = [
    `Just press **Create** and don't edit the title.`,
    '',
    `You're calling that the ${INDEX.name} closes **${direction === 'UP' ? 'higher' : 'lower'}** on ${prettyDate(date)} than the session before.`,
    'The bot replies within a minute. Points land after the 4:00 PM ET close.',
    '',
    '_For fun only, not financial advice._',
  ].join('\n');
  return `https://github.com/${REPO}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}
