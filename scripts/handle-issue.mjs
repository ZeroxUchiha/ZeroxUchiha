// Runs when someone opens an issue: records a "Call: UP|DOWN | YYYY-MM-DD" and replies.
import { loadState, saveState, gh, REPO, CUTOFF, reached, prettyDate, now, INDEX } from './lib.mjs';
import { render } from './render.mjs';

const number = process.env.ISSUE_NUMBER;
const title = process.env.ISSUE_TITLE || '';
const login = process.env.ISSUE_AUTHOR || '';

const match = title.match(/call:\s*(up|down)\s*\|\s*(\d{4}-\d{2}-\d{2})/i);
if (!match) {
  console.log('Not a market call, ignoring.');
  process.exit(0);
}
const direction = match[1].toUpperCase();
const date = match[2];

const state = loadState();
const round = state.round;
const profile = `https://github.com/${REPO}`;
let reply;
let label = 'call';

if (date !== round.date) {
  label = 'expired';
  reply = `This button was for the ${prettyDate(date)} round, which is no longer open. `
    + `Today's round is **${prettyDate(round.date)}**: grab a fresh button on [my profile](https://github.com/${REPO.split('/')[0]}).`;
} else if (round.status !== 'open' || reached(round.date, CUTOFF)) {
  label = 'late';
  reply = `Calls for ${prettyDate(round.date)} closed at the 9:30 AM ET opening bell. `
    + `The next round opens after today's close, see you then on [my profile](https://github.com/${REPO.split('/')[0]}).`;
} else if (round.calls[login]) {
  label = 'duplicate';
  reply = `You already called **${round.calls[login].call}** for ${prettyDate(round.date)}, and your first call stands. Good luck!`;
} else {
  round.calls[login] = { call: direction, at: now().toISOString(), issue: Number(number) };
  const p = state.players[login] || { points: 0, streak: 0, best: 0, correct: 0, total: 0 };
  state.players[login] = p;
  saveState(state);
  render(state);

  const calls = Object.values(round.calls);
  const up = calls.filter((c) => c.call === 'UP').length;
  const down = calls.length - up;
  reply = [
    `🔒 **Locked in: ${direction === 'UP' ? '▲ HIGHER' : '▼ LOWER'}** for the ${INDEX.name} close on ${prettyDate(round.date)}.`,
    '',
    `Crowd so far: ▲ ${up} · ▼ ${down}.`,
    p.streak > 0 ? `You're on a **${p.streak}-day streak**, keep it going.` : '',
    '',
    'Scoring: +10 for a right call, plus a streak bonus (+2 per day in a row, up to +10). '
      + `Results post after 4:00 PM ET on the [Hall of Fame](https://github.com/${REPO.split('/')[0]}).`,
    '',
    '_For fun only, not financial advice._',
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
}

await gh('POST', `/repos/${REPO}/issues/${number}/comments`, { body: `@${login} ${reply}` });
await gh('POST', `/repos/${REPO}/issues/${number}/labels`, { labels: [label] }).catch((e) => console.warn(e.message));
await gh('PATCH', `/repos/${REPO}/issues/${number}`, { state: 'closed', state_reason: label === 'call' ? 'completed' : 'not_planned' });
console.log(`#${number} ${login} ${direction} ${date} -> ${label} (${profile})`);
