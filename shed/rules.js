/* The rules of Shed, kept apart from the drawing so they can be tested on their own. */
const Rules = (() => {
  'use strict';

  const SIZE = 13;
  const START_LENGTH = 45; // eleven meals to get down to a dot
  const PER_MEAL = 4; // squares of tail shed each time
  const GRACE = 3; // ticks you can press against something before it ends the game
  const STEP = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };

  const cell = (col, row) => row * SIZE + col;

  // The square next to this one, or null at the edge of the board.
  function beside(from, dir) {
    const col = (from % SIZE) + STEP[dir][0];
    const row = Math.floor(from / SIZE) + STEP[dir][1];
    return col < 0 || row < 0 || col >= SIZE || row >= SIZE ? null : cell(col, row);
  }

  // One long snake that winds back and forth to fill the board, with two free rows between its bends.
  // Returned head first.
  function coil() {
    const body = [];
    let across = 1;
    for (let row = SIZE - 2; row > 0; row -= 3) {
      for (let i = 0; i < SIZE - 2; i++) body.push(cell(across > 0 ? 1 + i : SIZE - 2 - i, row));
      const turn = across > 0 ? SIZE - 2 : 1;
      if (row > 3) body.push(cell(turn, row - 1), cell(turn, row - 2));
      across = -across;
    }
    return body.reverse().slice(0, START_LENGTH);
  }

  const skinCells = (skins) => new Set(skins.flat());

  // Somewhere for the next meal: in reach, off the snake, and not down a dead end if that can be helped.
  function placeFood({ body, skins }, random) {
    const walls = skinCells(skins);
    const open = (c) => c !== null && !walls.has(c);
    const seen = new Set([body[0]]);
    for (const c of seen) for (const dir in STEP) { const n = beside(c, dir); if (open(n)) seen.add(n); }
    const free = [...seen].filter((c) => !body.includes(c));
    const roomy = free.filter((c) => Object.keys(STEP).filter((dir) => open(beside(c, dir))).length > 1);
    const spots = roomy.length ? roomy : free;
    return spots.length ? spots[Math.floor(random() * spots.length)] : null;
  }

  function create(random = Math.random) {
    const body = coil();
    const dir = Object.keys(STEP).find((d) => beside(body[1], d) === body[0]);
    const state = { body, dir, skins: [], food: null, ticks: 0, pressed: 0, left: null, over: null };
    return { ...state, food: placeFood(state, random) };
  }

  // One tick. `turn` is the direction the player wants, if any.
  function tick(state, turn = null, random = Math.random) {
    if (state.over) return state;
    const dir = turn && (state.body.length === 1 || turn !== OPPOSITE[state.dir]) ? turn : state.dir;
    const next = beside(state.body[0], dir);
    // The very end of the tail moves out of the way this tick, so it doesn't count.
    const blocked = next === null || skinCells(state.skins).has(next) || state.body.slice(0, -1).includes(next);
    const ticks = state.ticks + 1;
    if (blocked) {
      const pressed = state.pressed + 1;
      return { ...state, dir, ticks, pressed, left: null, over: pressed > GRACE ? 'crashed' : null };
    }

    const body = [next, ...state.body.slice(0, -1)];
    const left = state.body[state.body.length - 1]; // the square the tail has just left
    const moved = { ...state, dir, body, ticks, left, pressed: 0 };
    if (next !== state.food) return moved;

    const keep = Math.max(1, body.length - PER_MEAL);
    const eaten = { ...moved, body: body.slice(0, keep), skins: [...state.skins, body.slice(keep)], left: null };
    if (keep === 1) return { ...eaten, food: null, over: 'won' };
    return { ...eaten, food: placeFood(eaten, random) };
  }

  return { SIZE, START_LENGTH, PER_MEAL, STEP, OPPOSITE, beside, create, tick };
})();
if (typeof module !== 'undefined') module.exports = Rules;
