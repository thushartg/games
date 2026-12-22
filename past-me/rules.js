/* The rules of Past Me, kept apart from the drawing so they can be tested on their own. */
const Rules = (() => {
  'use strict';

  /*
   * A room's map uses . for floor, # for a pillar, S for where you start and 1 to 9 for the doors, in order.
   * `forgives` is how many earlier paths you may clear away.
   */
  const LEVELS = [
    { map: ['......', '....#.', '...1..', '....3.', '......', '2.S...'], forgives: 0 },
    { map: ['3.....', '......', '...1..', '......', '2.....', 'S.....'], forgives: 0 },
    { map: ['....S4', '...2..', '3.....', '......', '.1....', '......'], forgives: 0 },
    { map: ['......', '......', '....31', '......', '2.....', '4..S..'], forgives: 0 },
    { map: ['5.....S', '.2.....', '.....3.', '.......', '...1..4', '.......', '.......'], forgives: 0 },
    { map: ['......', '3S....', '...5.2', '......', '......', '..461.'], forgives: 0 },
    { map: ['#.#2.', '.1.4.', '.....', '.3S..', '.....'], forgives: 1 },
    { map: ['......', '......', '...1..', '......', '24....', '...S35'], forgives: 1 },
    { map: ['......3', '.5.74..', '.1.....', '.......', '...S...', '.....6.', '...2...'], forgives: 0 },
    { map: ['.......', '.......', '...6...', '.S.3..4', '.......', '.......', '2....15'], forgives: 1 },
    { map: ['.....5..', '..2.....', '....7...', '6.......', '..1.....', '....8.4.', '.S3.....', '........'], forgives: 0 },
    { map: ['1....S', '...2.5', '......', '..4...', '....6.', '.7.3..'], forgives: 1 },
  ];

  // Cells are numbered left to right, top to bottom.
  function neighbours(size, cell) {
    const col = cell % size;
    const out = [];
    if (cell >= size) out.push(cell - size);
    if (cell < size * (size - 1)) out.push(cell + size);
    if (col > 0) out.push(cell - 1);
    if (col < size - 1) out.push(cell + 1);
    return out;
  }

  function parse({ map }) {
    const flat = map.join('');
    const doors = [];
    for (let n = 1; flat.includes(n); n++) doors.push(flat.indexOf(n));
    return { size: map.length, start: flat.indexOf('S'), doors, pillars: [...flat].flatMap((c, i) => (c === '#' ? [i] : [])) };
  }

  const create = (level) => {
    const room = parse(level);
    return {
      room,
      me: room.start,
      trail: [room.start], // this crossing so far
      paths: [], // earlier crossings, now walls
      forgives: level.forgives,
      cut: [], // doors that can no longer be reached
      stuck: false, // the way is blocked, but forgiving a path would open it
      over: null, // 'out' or 'trapped'
    };
  };

  // The door you're heading for. Doors after it stay shut until it's their turn.
  const doorNow = ({ room, paths }) => room.doors[paths.length];
  const wallsOf = ({ room, paths }) => new Set([...room.pillars, ...paths.flat()]);

  function reachable(size, walls, from) {
    const seen = new Set([from]);
    for (const cell of seen) for (const n of neighbours(size, cell)) if (!walls.has(n)) seen.add(n);
    return seen;
  }

  // Works out what can still be reached from where this crossing began.
  function judge(state) {
    const { room, paths, trail, forgives } = state;
    if (paths.length === room.doors.length) return { ...state, cut: [], stuck: false, over: 'out' };
    const later = room.doors.slice(paths.length + 1);
    const opens = (gone) => {
      const walls = wallsOf({ room, paths: paths.filter((_, i) => i !== gone) });
      return reachable(room.size, new Set([...walls, ...later]), trail[0]).has(doorNow(state));
    };
    const inReach = reachable(room.size, wallsOf(state), trail[0]);
    const cut = room.doors.flatMap((door, i) => (i >= paths.length && !inReach.has(door) ? [i + 1] : []));
    const blocked = !opens(-1);
    const wayOut = forgives > 0 && (!blocked || paths.some((_, i) => opens(i)));
    return { ...state, cut, stuck: blocked && wayOut, over: (blocked || cut.length) && !wayOut ? 'trapped' : null };
  }

  // One step. Going back the way you came undoes it. Returns null if the way is blocked.
  function walk(state, cell) {
    if (state.over) return null;
    const { room, trail } = state;
    if (trail.length > 1 && cell === trail[trail.length - 2]) return { ...state, me: cell, trail: trail.slice(0, -1) };
    const shut = room.doors.slice(state.paths.length + 1).includes(cell);
    if (!neighbours(room.size, state.me).includes(cell) || trail.includes(cell) || shut || wallsOf(state).has(cell)) return null;
    if (cell !== doorNow(state)) return { ...state, me: cell, trail: [...trail, cell] };
    return judge({ ...state, me: cell, trail: [cell], paths: [...state.paths, trail] });
  }

  // Forgiving an earlier crossing clears its walls. Its place in the list stays, now empty.
  function forgive(state, index) {
    if (state.over || state.forgives < 1 || !state.paths[index] || !state.paths[index].length) return null;
    return judge({ ...state, forgives: state.forgives - 1, paths: state.paths.map((path, i) => (i === index ? [] : path)) });
  }

  return { LEVELS, neighbours, create, doorNow, wallsOf, reachable, walk, forgive };
})();
if (typeof module !== 'undefined') module.exports = Rules;
