/* The rules of Bluff and Pole, kept apart from the drawing so they can be tested on their own. */
const Rules = (() => {
  'use strict';

  const SIDE = 6;
  const LAST = 36;
  // Sharadi: head -> tail. Poles: foot -> top.
  const SHARADIS = { 17: 5, 28: 16, 35: 23 };
  const POLES = { 3: 15, 12: 24, 19: 31 };

  // Rows alternate direction, starting bottom left. Row 0 is the bottom.
  function colRow(n) {
    const row = Math.floor((n - 1) / SIDE);
    const i = (n - 1) % SIDE;
    return { col: row % 2 ? SIDE - 1 - i : i, row };
  }
  const square = (col, row) => row * SIDE + (row % 2 ? SIDE - 1 - col : col) + 1;

  // Where moving n squares finishes. Reaching or passing the last square wins.
  function go(at, n) {
    const land = Math.min(LAST, at + n);
    if (SHARADIS[land]) return { land, end: SHARADIS[land], by: 'sharadi' };
    if (POLES[land]) return { land, end: POLES[land], by: 'pole' };
    return { land, end: land, by: null };
  }

  // Being dragged: one row straight down, or back to the start from the bottom row.
  function dragged(at) {
    const { col, row } = colRow(at);
    return row === 0 ? 1 : square(col, row - 1);
  }

  // Plays out a turn once everyone has decided. `caller` is null if nobody called.
  // squares: where each player stands. Whoever called wrongly, or lied and got caught, is dragged down.
  function settle(squares, turn, { roll, claim, caller = null }) {
    const lied = roll !== claim;
    const next = [...squares];
    let loser = null;
    if (caller !== null) {
      loser = lied ? turn : caller;
      next[loser] = dragged(next[loser]);
    }
    const move = loser === turn ? null : go(next[turn], claim);
    if (move) next[turn] = move.end;
    return { squares: next, lied, loser, move, winner: next[turn] === LAST ? turn : null };
  }

  /* ---------- How the computer thinks ---------- */

  const SIX = [1, 2, 3, 4, 5, 6];
  const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

  // What a move is worth, in squares. Winning is worth a lot more than getting close.
  function worth(at, n) {
    const { end } = go(at, n);
    return end - at + (end === LAST ? 12 : 0);
  }

  // Better options are likelier but never certain, so the computer stays hard to read.
  function pick(scores, heat, random) {
    const top = Math.max(...scores);
    const weights = scores.map((s) => Math.exp((s - top) / heat));
    let left = random() * weights.reduce((a, b) => a + b);
    for (let i = 0; i < weights.length; i++) {
      left -= weights[i];
      if (left <= 0) return i;
    }
    return weights.length - 1;
  }

  // callRate: how often the other players have been calling, 0 to 1.
  function chooseClaim({ at, roll, callRate }, random = Math.random) {
    const loss = at - dragged(at);
    const scores = SIX.map((n) => {
      const gain = worth(at, n);
      const called = clamp(callRate * (.5 + clamp((gain - 2) / 12, 0, 1)), .05, .95);
      // Telling the truth and being called is good news: the caller gets dragged instead.
      return n === roll ? gain + called * 5 : (1 - called) * gain - called * loss;
    });
    return 1 + pick(scores, 3, random);
  }

  // How likely a claim is to be a lie, for a player who lies about a poor roll at the given rate.
  function lieChance(at, claim, lieRate) {
    const gains = SIX.map((n) => worth(at, n));
    const claimed = gains[claim - 1];
    let lying = 0;
    for (const roll of SIX) {
      const better = gains.filter((g) => g > gains[roll - 1]);
      if (claimed <= gains[roll - 1]) continue;
      const total = better.reduce((sum, g) => sum + Math.exp(g / 6), 0);
      lying += lieRate * Math.exp(claimed / 6) / total;
    }
    const honest = gains.some((g) => g > claimed) ? 1 - lieRate : 1;
    return lying / (lying + honest);
  }

  // Should the player on square `me` call this claim?
  function decideCall({ at, claim, me, lieRate }, random = Math.random) {
    const lie = lieChance(at, claim, lieRate);
    const stopped = worth(at, claim) + (at - dragged(at));
    const risk = me - dragged(me);
    const edge = lie * stopped - (1 - lie) * risk;
    return random() < 1 / (1 + Math.exp(-edge / 4));
  }

  return { SIDE, LAST, SHARADIS, POLES, colRow, square, go, dragged, settle, chooseClaim, lieChance, decideCall };
})();
if (typeof module !== 'undefined') module.exports = Rules;
