// Writes README.md and the animated SVG cards from data/state.json.
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, OWNER, INDEX, callUrl, prettyDate, loadState, now } from './lib.mjs';

const C = {
  bg: '#0b0d10', panel: '#11151a', line: '#232a33', amber: '#ffb000', text: '#e6e6e6',
  muted: '#8b949e', up: '#2ecc71', down: '#ff5c5c',
};
const FONT = `ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fmt = (n) => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = (n) => `${n > 0 ? '+' : ''}${fmt(n)}`;

export function render(state) {
  mkdirSync(path.join(ROOT, 'assets'), { recursive: true });
  const w = (f, s) => writeFileSync(path.join(ROOT, 'assets', f), s);
  w('header.svg', header());
  w('round.svg', roundCard(state));
  w('btn-up.svg', button('UP'));
  w('btn-down.svg', button('DOWN'));
  writeFileSync(path.join(ROOT, 'README.md'), readme(state));
}

// ---------------------------------------------------------------- header
function header() {
  const lines = [
    ['$ whoami', C.amber],
    ['Pierre-Carl Gagnon · software developer · Varennes, QC', C.text],
    ['$ cat focus.txt', C.amber],
    ['data pipelines · AI tooling · full-stack apps · quantitative finance', C.text],
    ['$ ./market-call --today', C.amber],
  ];
  const step = 0.9;
  const rows = lines.map(([t, color], i) => {
    const y = 78 + i * 24;
    const width = t.length * 8.6 + 4;
    const begin = (i * step).toFixed(2);
    return `
    <clipPath id="c${i}"><rect x="28" y="${y - 16}" height="22" width="0">
      <animate attributeName="width" from="0" to="${width}" begin="${begin}s" dur="${(t.length * 0.025 + 0.2).toFixed(2)}s" fill="freeze"/>
    </rect></clipPath>
    <text x="30" y="${y}" fill="${color}" clip-path="url(#c${i})">${esc(t)}</text>`;
  }).join('');
  const cursorX = 30 + lines.at(-1)[0].length * 8.6 + 6;
  const cursorBegin = ((lines.length - 1) * step + 0.6).toFixed(2);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="220" viewBox="0 0 900 220" font-family="${FONT}" font-size="14">
  <rect width="900" height="220" rx="12" fill="${C.bg}" stroke="${C.line}"/>
  <rect width="900" height="34" rx="12" fill="${C.panel}"/>
  <rect y="22" width="900" height="12" fill="${C.panel}"/>
  <circle cx="22" cy="17" r="5.5" fill="#ff5f57"/><circle cx="40" cy="17" r="5.5" fill="#febc2e"/><circle cx="58" cy="17" r="5.5" fill="#28c840"/>
  <text x="450" y="22" text-anchor="middle" fill="${C.muted}" font-size="12">zeroxuchiha@github: ~/market-regime-radar</text>
  <text x="872" y="22" text-anchor="end" fill="${C.amber}" font-size="12" font-weight="700">MRR ◆ LIVE</text>
  ${rows}
  <rect x="${cursorX}" y="186" width="9" height="17" fill="${C.amber}" opacity="0">
    <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.01;0.5;0.51" dur="1s" begin="${cursorBegin}s" repeatCount="indefinite"/>
  </rect>
</svg>
`;
}

// ---------------------------------------------------------------- round card
function roundCard(state) {
  const { round, closes, history } = state;
  const calls = Object.values(round.calls);
  const up = calls.filter((c) => c.call === 'UP').length;
  const down = calls.length - up;
  const total = calls.length;
  const upPct = total ? Math.round((up / total) * 100) : 50;
  const last = closes.at(-1);
  const prev = closes.at(-2);
  const chg = last && prev ? ((last.close - prev.close) / prev.close) * 100 : null;
  const open = round.status === 'open';

  const status = open
    ? { text: 'OPEN · calls lock at 9:30 AM ET', color: C.up }
    : { text: 'LOCKED · scoring after the 4:00 PM ET close', color: C.amber };

  // sparkline (right panel 520..870 x 60..170)
  let spark = `<text x="695" y="120" text-anchor="middle" fill="${C.muted}">waiting for market data…</text>`;
  if (closes.length > 1) {
    const xs = closes.map((_, i) => 530 + (i * 330) / (closes.length - 1));
    const vals = closes.map((c) => c.close);
    const lo = Math.min(...vals); const hi = Math.max(...vals);
    const ys = vals.map((v) => 165 - ((v - lo) / (hi - lo || 1)) * 95);
    const d = xs.map((x, i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${ys[i].toFixed(1)}`).join(' ');
    const trendUp = vals.at(-1) >= vals[0];
    const col = trendUp ? C.up : C.down;
    const lx = xs.at(-1).toFixed(1); const ly = ys.at(-1).toFixed(1);
    spark = `
    <defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${col}" stop-opacity="0.28"/><stop offset="1" stop-color="${col}" stop-opacity="0"/>
    </linearGradient></defs>
    <path d="${d} L${lx},172 L530,172 Z" fill="url(#fill)" opacity="0">
      <animate attributeName="opacity" from="0" to="1" begin="1.4s" dur="0.8s" fill="freeze"/>
    </path>
    <path d="${d}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round" stroke-dasharray="1400" stroke-dashoffset="1400">
      <animate attributeName="stroke-dashoffset" from="1400" to="0" dur="1.6s" fill="freeze"/>
    </path>
    <circle cx="${lx}" cy="${ly}" r="4" fill="${col}"/>
    <circle cx="${lx}" cy="${ly}" r="4" fill="none" stroke="${col}">
      <animate attributeName="r" values="4;13" dur="1.6s" repeatCount="indefinite"/>
      <animate attributeName="opacity" values="0.9;0" dur="1.6s" repeatCount="indefinite"/>
    </circle>
    <text x="530" y="188" fill="${C.muted}" font-size="11">${esc(closes[0].date)}</text>
    <text x="860" y="188" text-anchor="end" fill="${C.muted}" font-size="11">${esc(closes.at(-1).date)}</text>
    <text x="860" y="58" text-anchor="end" fill="${C.muted}" font-size="11">${closes.length} sessions</text>`;
  }

  const lastLine = last
    ? `<text x="30" y="132" fill="${C.muted}">last close</text>
       <text x="140" y="132" fill="${C.text}" font-weight="700">${fmt(last.close)}</text>
       ${chg == null ? '' : `<text x="250" y="132" fill="${chg >= 0 ? C.up : C.down}" font-weight="700">${chg >= 0 ? '▲' : '▼'} ${signed(chg)}%</text>`}
       <text x="30" y="154" fill="${C.muted}" font-size="12">${esc(prettyDate(last.date))}</text>`
    : '';

  const prevRound = history[0];
  const prevLine = prevRound
    ? `<text x="30" y="250" fill="${C.muted}" font-size="12">last round ${esc(prevRound.date)}: ${INDEX.short} ${prevRound.result === 'UP' ? '▲' : prevRound.result === 'DOWN' ? '▼' : '■'} ${signed(prevRound.changePct)}% · ${prevRound.winners.length}/${prevRound.up + prevRound.down} called it</text>`
    : `<text x="30" y="250" fill="${C.muted}" font-size="12">first round, be the first on the board</text>`;

  const barW = 840;
  const upW = Math.round((barW * upPct) / 100);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="270" viewBox="0 0 900 270" font-family="${FONT}" font-size="14">
  <rect width="900" height="270" rx="12" fill="${C.bg}" stroke="${C.line}"/>
  <text x="30" y="40" fill="${C.amber}" font-size="12" font-weight="700" letter-spacing="2">TODAY'S CALL · ${INDEX.name.toUpperCase()} (${INDEX.short})</text>
  <text x="30" y="72" fill="${C.text}" font-size="22" font-weight="700">${esc(prettyDate(round.date))}</text>
  <text x="30" y="98" fill="${C.text}">Higher or lower than the previous close?</text>
  ${lastLine}
  <g>
    <circle cx="36" cy="178" r="5" fill="${status.color}">
      <animate attributeName="opacity" values="1;0.25;1" dur="1.4s" repeatCount="indefinite"/>
    </circle>
    <text x="50" y="183" fill="${status.color}" font-size="13" font-weight="700">${status.text}</text>
  </g>
  <rect x="520" y="48" width="350" height="148" rx="8" fill="${C.panel}" stroke="${C.line}"/>
  ${spark}
  <text x="30" y="214" fill="${C.up}" font-size="12" font-weight="700">▲ HIGHER ${up}</text>
  <text x="870" y="214" text-anchor="end" fill="${C.down}" font-size="12" font-weight="700">${down} LOWER ▼</text>
  <rect x="30" y="222" width="${barW}" height="8" rx="4" fill="${total ? C.down : C.line}"/>
  <rect x="30" y="222" width="0" height="8" rx="4" fill="${total ? C.up : C.line}">
    <animate attributeName="width" from="0" to="${total ? upW : barW / 2}" dur="1.2s" fill="freeze"/>
  </rect>
  ${prevLine}
</svg>
`;
}

// ---------------------------------------------------------------- buttons
function button(dir) {
  const up = dir === 'UP';
  const col = up ? C.up : C.down;
  const label = up ? '▲  HIGHER' : '▼  LOWER';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="210" height="52" viewBox="0 0 210 52" font-family="${FONT}">
  <rect x="2" y="2" width="206" height="48" rx="10" fill="${C.bg}" stroke="${col}" stroke-width="2">
    <animate attributeName="stroke-opacity" values="1;0.35;1" dur="2s" repeatCount="indefinite"/>
  </rect>
  <text x="105" y="33" text-anchor="middle" fill="${col}" font-size="18" font-weight="700" letter-spacing="1">${label}</text>
</svg>
`;
}

// ---------------------------------------------------------------- README
function readme(state) {
  const v = Date.parse(state.updated || now().toISOString()) || 0;
  const { round, players, history } = state;
  const open = round.status === 'open';

  const board = Object.entries(players)
    .filter(([, p]) => p.total > 0)
    .sort(([, a], [, b]) => b.points - a.points || b.best - a.best || b.correct - a.correct)
    .slice(0, 10);
  const medals = ['🥇', '🥈', '🥉'];
  const boardRows = board.length
    ? board.map(([login, p], i) => `| ${medals[i] || i + 1} | <img src="https://github.com/${login}.png?size=40" width="20" height="20"> [@${login}](https://github.com/${login}) | **${p.points}** | ${p.correct}/${p.total} (${Math.round((p.correct / p.total) * 100)}%) | ${p.streak}${p.streak >= 3 ? ' 🔥' : ''} | ${p.best} |`).join('\n')
    : '| – | *Nobody yet. Make the first call above* | – | – | – | – |';

  const recent = history.slice(0, 7);
  const recentRows = recent.length
    ? recent.map((h) => `| ${h.date} | ${h.result === 'UP' ? '🟢 ▲' : h.result === 'DOWN' ? '🔴 ▼' : '⚪ ■'} ${h.changePct > 0 ? '+' : ''}${h.changePct.toFixed(2)}% | ${fmt(h.close)} | ▲ ${h.up} · ▼ ${h.down} | ${h.winners.length}/${h.up + h.down} |`).join('\n')
    : '| – | *First round in progress* | – | – | – |';

  const buttons = open
    ? `<a href="${callUrl('UP', round.date)}"><img src="assets/btn-up.svg?v=${v}" alt="Call HIGHER" width="210"></a>
&nbsp;&nbsp;
<a href="${callUrl('DOWN', round.date)}"><img src="assets/btn-down.svg?v=${v}" alt="Call LOWER" width="210"></a>`
    : `<sub>🔒 Calls for ${prettyDate(round.date)} are locked. The next round opens right after the 4:00 PM ET close.</sub>`;

  return `<!-- Generated by scripts/render.mjs. Edit the script, not this file. -->
<div align="center">
  <img src="assets/header.svg?v=${v}" alt="Pierre-Carl Gagnon, software developer" width="100%">
</div>

## 📈 Daily Market Call

Every trading day, one question: will the **${INDEX.name}** close **higher or lower** than the session before? Make your call, then come back after the bell to see if you got it.

<div align="center">
  <img src="assets/round.svg?v=${v}" alt="Today's round: ${INDEX.name}, ${prettyDate(round.date)}" width="100%">
  <br><br>
${buttons}
</div>

**How it works**
- One click opens a pre-filled GitHub issue. Press **Create** and your call is locked.
- A GitHub Actions bot records it within a minute and replies with the crowd so far.
- Calls close at the **9:30 AM ET** opening bell. After the **4:00 PM ET** close the bot scores the round and opens the next one.
- **+10** points for a right call, plus a streak bonus (**+2** per day in a row, up to +10). One call per person per day.

### 🏆 Hall of Fame

| # | Player | Points | Right calls | Streak | Best |
|:-:|:--|--:|:-:|:-:|:-:|
${boardRows}

<details>
<summary><b>🗓 Recent rounds</b></summary>

| Session | ${INDEX.short} | Close | Crowd | Called it |
|:--|:--|--:|:-:|:-:|
${recentRows}

</details>

---

### 👋 About me

I'm Pierre-Carl, a software developer from Québec. I build data pipelines, AI tooling and full-stack apps, and I spend my free time on quantitative finance.

- 🔭 Building **Market Regime Radar**, a Bloomberg-style market terminal with an AI analyst (Python, Streamlit, Plotly, PostgreSQL)
- 📡 Software developer intern at **EcoTuned**: telemetry pipelines and AI automation
- 🚀 Lead developer at **3dkeycap**: a large-scale Angular / TypeScript / Firebase app
- 🎓 Studying software at **ÉTS Montréal**

![Python](https://img.shields.io/badge/Python-0b0d10?style=flat-square&logo=python&logoColor=ffb000)
![TypeScript](https://img.shields.io/badge/TypeScript-0b0d10?style=flat-square&logo=typescript&logoColor=ffb000)
![Angular](https://img.shields.io/badge/Angular-0b0d10?style=flat-square&logo=angular&logoColor=ffb000)
![Vue.js](https://img.shields.io/badge/Vue.js-0b0d10?style=flat-square&logo=vuedotjs&logoColor=ffb000)
![Firebase](https://img.shields.io/badge/Firebase-0b0d10?style=flat-square&logo=firebase&logoColor=ffb000)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-0b0d10?style=flat-square&logo=postgresql&logoColor=ffb000)
![Streamlit](https://img.shields.io/badge/Streamlit-0b0d10?style=flat-square&logo=streamlit&logoColor=ffb000)
![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-0b0d10?style=flat-square&logo=githubactions&logoColor=ffb000)

<sub>Built with GitHub Actions, Node.js and animated SVGs. No server, no database. Market data: ${INDEX.short} daily closes. For fun only, not financial advice. Last update ${esc(state.updated || '')}.</sub>
`;
}

// allow `node scripts/render.mjs`
if (import.meta.url === pathToFileURL(process.argv[1]).href) render(loadState());
