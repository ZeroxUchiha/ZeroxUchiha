// Scheduled tick: lock the round at the bell, score it after the close, open the next one.
import {
  loadState, saveState, fetchCloses, reached, etToday, nextTradingDay, isTradingDay,
  CUTOFF, SETTLE, round2,
} from './lib.mjs';
import { render } from './render.mjs';

const state = loadState();
let changed = process.argv.includes('--render');
const log = (...a) => console.log('[settle]', ...a);

// 1) refresh closes (also keeps the sparkline fresh)
let closes = null;
try {
  closes = await fetchCloses();
  const last30 = closes.slice(-30);
  if (JSON.stringify(last30) !== JSON.stringify(state.closes)) {
    state.closes = last30;
    changed = true;
  }
} catch (e) {
  log('market data unavailable:', e.message);
}

// 2) lock at the opening bell
const round = state.round;
if (round.status === 'open' && reached(round.date, CUTOFF)) {
  round.status = 'locked';
  changed = true;
  log(`locked ${round.date} with ${Object.keys(round.calls).length} calls`);
}

// 3) score after the close
if (round.status === 'locked' && reached(round.date, SETTLE) && closes) {
  const i = closes.findIndex((c) => c.date === round.date);
  if (i > 0) {
    score(closes[i - 1].close, closes[i].close);
    openNext(round.date);
    changed = true;
  } else if (etToday() > round.date) {
    // the session never happened (unplanned closure): carry the calls to the next session
    log(`no bar for ${round.date}, carrying calls forward`);
    round.date = nextTradingDay(round.date);
    round.status = reached(round.date, CUTOFF) ? 'locked' : 'open';
    changed = true;
  } else {
    log(`close for ${round.date} not published yet`);
  }
}

// a brand-new repo whose first round date is a non-trading day
if (!isTradingDay(round.date)) {
  round.date = nextTradingDay(round.date);
  changed = true;
}

if (changed) {
  saveState(state);
  render(state);
  log('state updated');
} else {
  log('nothing to do');
}

function score(prevClose, close) {
  const changePct = round2(((close - prevClose) / prevClose) * 100);
  const result = close > prevClose ? 'UP' : close < prevClose ? 'DOWN' : 'FLAT';
  const calls = Object.entries(round.calls);
  const winners = [];
  for (const [login, c] of calls) {
    const p = state.players[login] || (state.players[login] = { points: 0, streak: 0, best: 0, correct: 0, total: 0 });
    p.last = round.date;
    if (result === 'FLAT') continue;
    p.total += 1;
    if (c.call === result) {
      p.correct += 1;
      p.streak += 1;
      p.best = Math.max(p.best, p.streak);
      p.points += 10 + Math.min((p.streak - 1) * 2, 10);
      winners.push(login);
    } else {
      p.streak = 0;
    }
  }
  state.history.unshift({
    date: round.date, prevClose, close, changePct, result,
    up: calls.filter(([, c]) => c.call === 'UP').length,
    down: calls.filter(([, c]) => c.call === 'DOWN').length,
    winners,
  });
  state.history = state.history.slice(0, 30);
  log(`scored ${round.date}: ${result} ${changePct}% · ${winners.length}/${calls.length} right`);
}

function openNext(fromDate) {
  const date = nextTradingDay(fromDate);
  state.round = { date, status: reached(date, CUTOFF) ? 'locked' : 'open', calls: {} };
  log(`opened ${date}`);
}
