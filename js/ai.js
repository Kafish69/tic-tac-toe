// Computer player for every mode: minimax with alpha-beta pruning,
// iterative deepening and a time limit, plus a little randomness on lower levels.
import { play, canPlay, lines } from './engine.js';

export const LEVELS = {
  easy:   { name: 'Easy',   random: 0.5,  depth: 1,  ms: 100 },
  medium: { name: 'Medium', random: 0.12, depth: 3,  ms: 300 },
  hard:   { name: 'Hard',   random: 0,    depth: 12, ms: 900 },
};

const WIN = 1e6;
const TIMEOUT = Symbol('timeout');
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function legal(g) {
  const out = [];
  for (let i = 0; i < g.cells.length; i++) if (canPlay(g, i)) out.push(i);
  return out;
}

// how much a line is worth: [nothing, 1 mark, 2 marks, 3 marks ...]
function lineValue(cells, line, me, op, w) {
  let a = 0, b = 0;
  for (const i of line) { const v = cells[i]; if (v === me) a++; else if (v === op) b++; else if (v !== null) return 0; }
  if (a && b) return 0;
  return a ? w[a] : b ? -w[b] : 0;
}

function evaluate(g, me) {
  const op = me === 'X' ? 'O' : 'X';
  if (g.mode === 'ultimate') {
    let s = 0;
    for (const l of lines(3, 3)) s += lineValue(g.boards, l, me, op, [0, 30, 300, 0]);
    const bw = [3, 2, 3, 2, 4, 2, 3, 2, 3];
    for (let b = 0; b < 9; b++) {
      if (g.boards[b] === me) s += 40 * bw[b];
      else if (g.boards[b] === op) s -= 40 * bw[b];
      else if (g.boards[b] === null) {
        const sub = g.cells.slice(b * 9, b * 9 + 9);
        for (const l of lines(3, 3)) s += lineValue(sub, l, me, op, [0, 1, 6, 0]) * bw[b];
      }
    }
    if (g.active === -1) s += g.turn === me ? 15 : -15;   // a free move is a big advantage
    return s;
  }
  const w = g.k === 4 ? [0, 1, 8, 60, 0] : [0, 1, 10, 0];
  let s = 0;
  for (const l of lines(g.n, g.k)) s += lineValue(g.cells, l, me, op, w);
  if (g.mode === 'misere') s = -s;                          // lines are bad for you in misère
  if (g.mode === 'vanish') {                                // your oldest mark is about to leave
    const q = g.queues[g.turn];
    if (q.length >= 3) s += (g.turn === me ? -2 : 2);
  }
  return s;
}

// Order moves so good ones are tried first (makes pruning much faster)
function ordered(g, moves) {
  const n = g.mode === 'ultimate' ? 3 : g.n;
  const c = (n - 1) / 2;
  const score = i => {
    const j = g.mode === 'ultimate' ? i % 9 : i;
    const r = Math.floor(j / n), col = j % n;
    return -(Math.abs(r - c) + Math.abs(col - c));
  };
  return moves.slice().sort((a, b) => score(b) - score(a));
}

function minimax(g, depth, alpha, beta, me, ctx) {
  if (++ctx.nodes % 256 === 0 && now() > ctx.deadline) throw TIMEOUT;
  if (g.winner) {
    if (g.winner === 'draw') return 0;
    return g.winner === me ? WIN + depth : -WIN - depth;    // prefer quick wins, slow losses
  }
  if (depth === 0) return evaluate(g, me);
  const moves = ordered(g, legal(g));
  if (!moves.length) return 0;
  const maxing = g.turn === me;
  let best = maxing ? -Infinity : Infinity;
  for (const m of moves) {
    const v = minimax(play(g, m), depth - 1, alpha, beta, me, ctx);
    if (maxing) { if (v > best) best = v; if (best > alpha) alpha = best; }
    else { if (v < best) best = v; if (best < beta) beta = best; }
    if (beta <= alpha) break;
  }
  return best;
}

export function bestMove(g, level = 'medium') {
  const L = LEVELS[level] || LEVELS.medium;
  const moves = legal(g);
  if (!moves.length) return -1;
  if (moves.length === 1) return moves[0];
  if (Math.random() < L.random) return moves[Math.floor(Math.random() * moves.length)];

  const me = g.turn;
  // shuffle first so equal moves vary from game to game
  const root = moves.slice().sort(() => Math.random() - 0.5);
  const ctx = { deadline: now() + L.ms, nodes: 0 };
  let choice = root[0];
  const maxDepth = Math.min(L.depth, g.mode === 'vanish' ? 10 : moves.length);

  for (let d = 1; d <= maxDepth; d++) {
    let best = -Infinity, pick = choice;
    try {
      let alpha = -Infinity;
      // search last iteration's best first
      const order = [choice, ...root.filter(m => m !== choice)];
      for (const m of order) {
        const v = minimax(play(g, m), d - 1, alpha, Infinity, me, ctx);
        if (v > best) { best = v; pick = m; }
        if (best > alpha) alpha = best;
      }
    } catch (e) {
      if (e === TIMEOUT) break;
      throw e;
    }
    choice = pick;
    if (best >= WIN) break;          // found a forced win
  }
  return choice;
}
