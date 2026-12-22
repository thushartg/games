/* The rules of Side-Eye, kept apart from the drawing so they can be tested on their own. */
const Rules = (() => {
  'use strict';

  const SIZE = 7;
  const HOLD = 3; // turns Sharadi keeps looking at a noise
  const STEP = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

  /*
   * A level's map uses . for floor, # for a pillar, S for the start and D for the door.
   * Each saw is [col, row, col, row, start, direction]: the two ends of its track,
   * how many squares along it begins, and 1 or -1 for which way it sets off.
   */
  const LEVELS = [
    { map: ['..#D...', '......#', '....#..', '......#', 'S......', '.......', '#..#...'], saws: [[1, 1, 3, 1, 0, 1]], gaze: [6, -1], psst: 0, best: 8 },
    { map: ['..D....', '.......', '.......', '..#....', '#.##...', '...#...', 'S......'], saws: [[1, 1, 1, 5, 4, 1]], gaze: [4, 1], psst: 0, best: 11 },
    { map: ['..#....', '.....#.', '......D', '.......', '##.....', '.......', 'S......'], saws: [[2, 2, 2, 6, 1, 1], [3, 6, 6, 6, 3, 1]], gaze: [3, -1], psst: 0, best: 11 },
    { map: ['......D', '..#.#..', '..#....', '..#....', 'S......', '.#..#..', '.......'], saws: [[1, 4, 6, 4, 5, -1], [2, 0, 4, 0, 2, -1]], gaze: [6, -1], psst: 0, best: 13 },
    { map: ['......D', '.......', '.#.....', '......#', '#.#....', 'S#..#..', '...#...'], saws: [[5, 0, 5, 6, 1, 1], [3, 1, 3, 5, 0, 1], [4, 1, 4, 3, 1, 1]], gaze: [0, 1], psst: 0, best: 15 },
    { map: ['.......', '..#....', '..###.D', '#....#.', '......#', '.......', 'S....##'], saws: [[1, 1, 1, 5, 4, 1], [0, 0, 5, 0, 2, 1]], gaze: [4, -1], psst: 0, best: 20 },
    { map: ['#...#.D', '##.....', '..##...', '#...#.#', '.......', '.#...#.', '#..S.##'], saws: [[5, 1, 5, 3, 1, 1]], gaze: [3, 1], psst: 1, best: 10 },
    { map: ['.....D.', '.#.....', '#.#....', '.#.....', '#..#..#', '...#.#.', '..S#..#'], saws: [[2, 3, 4, 3, 2, 1], [3, 2, 5, 2, 2, 1]], gaze: [3, 1], psst: 1, best: 12 },
    { map: ['...#...', '..##..D', '..#.#..', '.....#.', '.......', '..#..#.', 'S#.....'], saws: [[6, 2, 6, 5, 0, -1]], gaze: [2, -1], psst: 1, best: 14 },
    { map: ['...#.#.', '.......', '......D', '..#....', '..##...', '....###', '#.#S...'], saws: [[1, 2, 1, 5, 0, -1], [0, 1, 0, 4, 1, 1]], gaze: [3, -1], psst: 1, best: 17 },
    { map: ['..D....', '...#...', '...#...', '.##.#..', '.#...#.', '.#.....', '#..S#..'], saws: [[6, 0, 6, 6, 3, -1], [5, 0, 5, 3, 3, 1]], gaze: [5, 1], psst: 1, best: 20 },
    { map: ['#D#...#', '....#.#', '..##...', '.#..#.#', '..#....', '.##.#..', '#.S....'], saws: [[5, 1, 5, 3, 0, -1], [0, 1, 3, 1, 2, 1]], gaze: [2, -1], psst: 1, best: 23 },
  ];

  const cell = (col, row) => row * SIZE + col;

  function parse(level) {
    const flat = level.map.join('');
    const saws = level.saws.map(([c1, r1, c2, r2]) => {
      const length = Math.max(Math.abs(c2 - c1), Math.abs(r2 - r1));
      return Array.from({ length: length + 1 }, (_, i) => cell(c1 + Math.sign(c2 - c1) * i, r1 + Math.sign(r2 - r1) * i));
    });
    return { pillars: new Set([...flat].flatMap((c, i) => (c === '#' ? [i] : []))), start: flat.indexOf('S'), door: flat.indexOf('D'), saws };
  }

  function create(level) {
    const room = parse(level);
    return {
      room,
      me: room.start,
      gaze: { row: level.gaze[0], dir: level.gaze[1], hold: 0, heard: null, delay: 0 },
      saws: level.saws.map(([, , , , at, dir]) => ({ at, dir })),
      psst: level.psst,
      turn: 0,
      over: null, // 'out' or 'caught'
    };
  }

  // Sharadi looks along the row from the right. A pillar blocks the view of everything behind it.
  function lit({ room, gaze }) {
    const cells = [];
    for (let col = SIZE - 1; col >= 0; col--) {
      const c = cell(col, gaze.row);
      if (room.pillars.has(c)) break;
      cells.push(c);
    }
    return cells;
  }
  const sawCell = (state, i) => state.room.saws[i][state.saws[i].at];
  const frozen = (state) => lit(state).includes(state.me);

  // Where Sharadi looks next: up and down the rows, unless a noise gets in the way.
  function nextGaze(gaze) {
    if (gaze.heard !== null) {
      return gaze.delay > 0
        ? { ...gaze, delay: gaze.delay - 1 }
        : { ...gaze, row: gaze.heard, heard: null, hold: HOLD - 1 };
    }
    if (gaze.hold > 0) return { ...gaze, hold: gaze.hold - 1 };
    const turnsBack = gaze.row + gaze.dir < 0 || gaze.row + gaze.dir >= SIZE;
    const dir = turnsBack ? -gaze.dir : gaze.dir;
    return { ...gaze, row: gaze.row + dir, dir };
  }

  function nextSaw(saw, track) {
    const turnsBack = saw.at + saw.dir < 0 || saw.at + saw.dir >= track.length;
    const dir = turnsBack ? -saw.dir : saw.dir;
    return { at: saw.at + dir, dir };
  }

  // One turn. Actions are 'up', 'down', 'left', 'right', 'wait' and 'psst'.
  // Returns null if it can't be done, in which case no time passes.
  function step(state, action) {
    if (state.over) return null;
    const { room } = state;
    const seen = lit(state);
    // Being looked at means you can only wait.
    const act = seen.includes(state.me) ? 'wait' : action;

    let { me, psst, gaze } = state;
    if (act === 'psst') {
      if (psst === 0) return null;
      psst -= 1;
      gaze = { ...gaze, heard: Math.floor(me / SIZE), delay: 1, hold: 0 };
    } else if (act !== 'wait') {
      const [dx, dy] = STEP[act];
      const col = (me % SIZE) + dx;
      const row = Math.floor(me / SIZE) + dy;
      if (col < 0 || row < 0 || col >= SIZE || row >= SIZE) return null;
      me = cell(col, row);
      // Pillars are solid, and so is a saw that's being held still.
      if (room.pillars.has(me) || state.saws.some((_, i) => sawCell(state, i) === me && seen.includes(me))) return null;
    }

    const saws = state.saws.map((saw, i) => (seen.includes(sawCell(state, i)) ? saw : nextSaw(saw, room.saws[i])));
    const caught = saws.some((saw, i) => {
      const before = sawCell(state, i);
      const after = room.saws[i][saw.at];
      return after === me || (after === state.me && before === me); // same square, or swapped places
    });
    return {
      room, me, saws, psst, gaze: nextGaze(gaze), turn: state.turn + 1,
      over: caught ? 'caught' : me === room.door ? 'out' : null,
    };
  }

  return { SIZE, HOLD, LEVELS, create, lit, frozen, sawCell, nextGaze, nextSaw, step };
})();
if (typeof module !== 'undefined') module.exports = Rules;
