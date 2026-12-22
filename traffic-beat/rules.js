/* The rules of Traffic Beat, kept apart from the drawing so they can be tested on their own. */
const Rules = (() => {
  'use strict';

  const SIZE = 5; // the junction is SIZE squares each way
  // How many beats each colour takes to move one square.
  const EVERY = { R: 1, B: 2, G: 3 };

  /*
   * Each lane is [side, line, queue]: the side its cars come in from, how many squares
   * along that side it sits (from the top or left), and the colours waiting, first car first.
   * `par` is the fewest taps that clear the level. `taps` is how many you get.
   */
  const LEVELS = [
    { lanes: [['left', 0, 'R'], ['bottom', 3, 'R']], par: 7, taps: 11 },
    { lanes: [['left', 3, 'R'], ['bottom', 3, 'R'], ['left', 0, 'B']], par: 10, taps: 14 },
    { lanes: [['right', 3, 'R'], ['top', 2, 'R'], ['top', 0, 'B']], par: 10, taps: 14 },
    { lanes: [['bottom', 4, 'B'], ['top', 3, 'B'], ['top', 2, 'R'], ['right', 2, 'G']], par: 15, taps: 19 },
    { lanes: [['bottom', 3, 'R'], ['left', 3, 'G'], ['top', 2, 'R'], ['left', 0, 'B']], par: 15, taps: 18 },
    { lanes: [['right', 0, 'BB'], ['bottom', 0, 'G'], ['top', 3, 'BR']], par: 17, taps: 20 },
    { lanes: [['right', 4, 'BR'], ['left', 2, 'G'], ['top', 4, 'G'], ['top', 3, 'B']], par: 16, taps: 19 },
    { lanes: [['right', 3, 'B'], ['top', 4, 'RB'], ['left', 4, 'BR'], ['top', 1, 'G']], par: 15, taps: 18 },
    { lanes: [['left', 2, 'B'], ['bottom', 3, 'RR'], ['right', 4, 'RG'], ['left', 3, 'B'], ['top', 0, 'B']], par: 15, taps: 17 },
    { lanes: [['right', 2, 'R'], ['left', 4, 'BBR'], ['bottom', 1, 'BR'], ['left', 3, 'G'], ['right', 0, 'B']], par: 16, taps: 18 },
    { lanes: [['bottom', 2, 'RG'], ['left', 1, 'RR'], ['top', 3, 'BR'], ['left', 3, 'BB'], ['top', 4, 'B']], par: 16, taps: 18 },
    { lanes: [['bottom', 0, 'BRB'], ['left', 0, 'GR'], ['right', 2, 'RR'], ['left', 1, 'BRR']], par: 16, taps: 18 },
  ];

  // Column and row of a car, `pos` squares into its lane.
  function spot([side, line], pos) {
    if (side === 'left') return { col: pos, row: line };
    if (side === 'right') return { col: SIZE - 1 - pos, row: line };
    if (side === 'top') return { col: line, row: pos };
    return { col: line, row: SIZE - 1 - pos };
  }

  const create = (level) => ({
    beat: 0,
    sent: level.lanes.map(() => 0), // cars that have left each queue
    cars: [], // on the road: { id, lane, colour, pos }
    over: null, // 'clear', 'crash' or 'late'
    crash: null, // ids of the two cars that met
  });

  const movesOn = (colour, beat) => beat % EVERY[colour] === 0;

  // One tap is one beat. It can also send the front car of a lane onto the road.
  // Returns null if that lane has nobody left to send.
  function tap(level, state, lane = null) {
    if (state.over) return null;
    if (lane !== null && state.sent[lane] >= level.lanes[lane][2].length) return null;
    const beat = state.beat + 1;
    const moved = state.cars.map((car) => (movesOn(car.colour, beat) ? { ...car, pos: car.pos + 1 } : car));
    const sent = [...state.sent];
    if (lane !== null) {
      moved.push({ id: `${lane}-${sent[lane]}`, lane, colour: level.lanes[lane][2][sent[lane]], pos: 0 });
      sent[lane] += 1;
    }
    const cars = moved.filter((car) => car.pos < SIZE);

    const taken = new Map();
    let crash = null;
    for (const car of cars) {
      const { col, row } = spot(level.lanes[car.lane], car.pos);
      const key = row * SIZE + col;
      if (taken.has(key)) crash = crash || [taken.get(key), car.id];
      taken.set(key, car.id);
    }

    const clear = !cars.length && sent.every((n, i) => n === level.lanes[i][2].length);
    let over = null;
    if (crash) over = 'crash';
    else if (clear) over = 'clear';
    else if (beat >= level.taps) over = 'late';
    return { beat, sent, cars, over, crash };
  }

  return { SIZE, EVERY, LEVELS, spot, create, movesOn, tap };
})();
if (typeof module !== 'undefined') module.exports = Rules;
