/* The rules of You Are Sharadi, kept apart from the drawing so they can be tested on their own. */
const Rules = (() => {
  'use strict';

  const LAST = 100;
  const START_HEAD = 45;
  const START_TAIL = 4;
  const MAX_TAIL = 9;
  const STRETCH = 2; // rows of tail gained by staying put
  const NERVE = 8; // rows a runner can fall before giving up
  // Foot -> top.
  const POLES = { 7: 27, 19: 42, 32: 52, 46: 75, 63: 83, 70: 90 };

  // Rows alternate direction, starting bottom left. Row 0 is the bottom.
  function colRow(n) {
    const row = Math.floor((n - 1) / 10);
    const i = (n - 1) % 10;
    return { col: row % 2 ? 9 - i : i, row };
  }
  const square = (col, row) => row * 10 + (row % 2 ? 9 - col : col) + 1;

  // Squares apart, counting diagonals as one step.
  function distance(a, b) {
    const p = colRow(a);
    const q = colRow(b);
    return Math.max(Math.abs(p.col - q.col), Math.abs(p.row - q.row));
  }
  const reach = (tail) => tail - 1; // each square moved costs a row of tail, and one row must be left

  const rollDie = (random) => 1 + Math.floor(random() * 6);
  const running = (runner) => runner.nerve > 0;

  function create(count, random = Math.random) {
    return {
      round: 1,
      head: START_HEAD,
      tail: START_TAIL,
      poles: { ...POLES },
      runners: Array.from({ length: count }, () => ({ at: 1, nerve: NERVE, roll: rollDie(random) })),
      result: null, // 'won' or 'lost'
    };
  }

  // What Sharadi would look like after an action, or null if it isn't allowed.
  // Actions: { type: 'stretch' }, { type: 'move', to } or { type: 'knock', foot }.
  // Knocking a pole down costs no tail, but it uses up the turn.
  function plan({ head, tail, poles, runners }, action) {
    if (action.type === 'stretch') return { head, tail: Math.min(MAX_TAIL, tail + STRETCH), poles };
    if (action.type === 'move') {
      const { to } = action;
      const left = tail - distance(head, to);
      const taken = to === head || to === LAST || runners.some((r) => running(r) && r.at === to);
      return taken || left < 1 ? null : { head: to, tail: left, poles };
    }
    if (action.type === 'knock' && poles[action.foot]) {
      const { [action.foot]: gone, ...standing } = poles;
      return { head, tail, poles: standing };
    }
    return null;
  }

  // What a runner's shown roll will do against that position.
  function foresee({ at, roll }, { head, tail, poles }) {
    if (at + roll > LAST) return { from: at, land: at, end: at, stuck: true };
    const land = at + roll;
    const top = land !== head && poles[land] ? poles[land] : null;
    const stop = top || land;
    if (stop !== head) return { from: at, land, top, end: stop };
    const { col, row } = colRow(head);
    const fall = Math.min(tail, row);
    return { from: at, land, top, end: square(col, row - fall), fall, bitten: true };
  }

  // Plays one round: Sharadi acts, then every runner takes the roll they were showing.
  function play(state, action, random = Math.random) {
    const sharadi = plan(state, action);
    if (!sharadi || state.result) return null;
    const moves = state.runners.map((r) => (running(r) ? foresee(r, sharadi) : null));
    const runners = state.runners.map((r, i) => (moves[i]
      ? { at: moves[i].end, nerve: Math.max(0, r.nerve - (moves[i].fall || 0)), roll: rollDie(random) }
      : r));
    let result = null;
    if (runners.some((r) => running(r) && r.at === LAST)) result = 'lost';
    else if (!runners.some(running)) result = 'won';
    return { moves, state: { ...sharadi, round: state.round + 1, runners, result } };
  }

  return { LAST, MAX_TAIL, NERVE, POLES, colRow, square, distance, reach, running, create, plan, foresee, play };
})();
if (typeof module !== 'undefined') module.exports = Rules;
