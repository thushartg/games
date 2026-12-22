(() => {
  'use strict';

  const { $, svg, html, show, status, tween, wait, ease, mix, tone, tune, count, list } = Kit;
  const { SIZE, EVERY, LEVELS } = Rules;
  const CELL = 104;
  const EDGE = 240; // the junction starts this far in, which leaves room for three waiting cars
  const STEPS = 12;
  const NAMES = { R: 'red', B: 'blue', G: 'green' };

  const TIPS = {
    0: 'Tap a waiting car to send it in.',
    1: 'Blue only moves on every second beat.',
    3: 'Green only moves on every third beat.',
  };

  const sounds = {
    R: () => tone(5200, 3800, .035, { type: 'square', gain: .014 }),
    B: () => tone(320, 170, .11, { type: 'triangle', gain: .16 }),
    G: () => tone(150, 45, .2, { gain: .34 }),
    send: () => tone(520, 640, .07, { gain: .07 }),
    bump: () => tone(130, 100, .08, { type: 'triangle', gain: .14 }),
    crash: () => { tone(420, 50, .5, { type: 'sawtooth', gain: .1 }); tone(1900, 300, .3, { type: 'square', gain: .03 }); },
    late: () => tune([330, 262], .16, .3, { type: 'triangle' }),
    clear: () => tune([523, 659, 784, 1047], .12, .3, { type: 'triangle' }),
  };

  let at = 0; // which junction
  let state = null;
  let history = []; // the state before each tap, for Undo
  let busy = false;
  let queue = []; // taps made while the last one was still moving
  let run = 0; // goes up whenever the junction is reset, so anything still moving knows to stop
  let cars = new Map(); // id -> { el, along, lane }

  const junctions = Kit.levels('traffic-beat', LEVELS.length, open);

  /* ---------- Drawing ---------- */

  // `along` is how far a car is from the side it came in from.
  function locate([side, line], along) {
    const across = EDGE + (line + .5) * CELL;
    if (side === 'left') return { x: along, y: across, turn: 0 };
    if (side === 'right') return { x: 1000 - along, y: across, turn: 180 };
    if (side === 'top') return { x: across, y: along, turn: 90 };
    return { x: across, y: 1000 - along, turn: -90 };
  }
  const waitingAt = (place) => EDGE - 54 - place * 78;
  const drivingAt = (pos) => EDGE + (pos + .5) * CELL;

  // A box covering part of a lane, from `a` to `b` along it.
  function strip(lane, a, b, width) {
    const p = locate(lane, a);
    const q = locate(lane, b);
    const flat = p.y === q.y;
    return {
      x: flat ? Math.min(p.x, q.x) : p.x - width / 2,
      y: flat ? p.y - width / 2 : Math.min(p.y, q.y),
      width: flat ? Math.abs(p.x - q.x) : width,
      height: flat ? width : Math.abs(p.y - q.y),
    };
  }

  // Stripes on the roof tell the colours apart too: one, two or three.
  function drawCar(parent, colour) {
    svg('rect', { x: -36, y: -26, width: 72, height: 52, rx: 15, fill: `var(--${colour})` }, parent);
    svg('rect', { x: 12, y: -19, width: 12, height: 38, rx: 5, class: 'glass' }, parent);
    for (let i = 0; i < EVERY[colour]; i++) svg('rect', { x: -27 + i * 11.5, y: -16, width: 6, height: 32, rx: 3, class: 'stripe' }, parent);
  }

  function put(car, along, fade = 1) {
    car.along = along;
    const { x, y, turn } = locate(car.lane, along);
    car.el.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn})`);
    car.el.setAttribute('opacity', fade);
  }

  // Where every car should be for a given state. Cars that have left aren't in it.
  function places(s) {
    const out = new Map();
    LEVELS[at].lanes.forEach(([, , queue], lane) => {
      for (let k = s.sent[lane]; k < queue.length; k++) out.set(`${lane}-${k}`, waitingAt(k - s.sent[lane]));
    });
    for (const car of s.cars) out.set(car.id, drivingAt(car.pos));
    return out;
  }

  function build() {
    const { lanes } = LEVELS[at];
    for (const id of ['roads', 'cars', 'gates', 'burst']) $(id).replaceChildren();
    cars = new Map();
    for (const lane of lanes) svg('rect', { ...strip(lane, -10, 1010, CELL - 6), class: 'road' }, $('roads'));
    lanes.forEach((lane, i) => {
      svg('rect', { ...strip(lane, EDGE - 9, EDGE - 1, CELL - 22), class: 'stop' }, $('roads'));
      // Arrows on the far side, so it's clear which way each lane runs.
      for (const along of [850, 900]) {
        const { x, y, turn } = locate(lane, along);
        svg('path', { d: 'M-9 -17L8 0L-9 17', class: 'heading', transform: `translate(${x} ${y}) rotate(${turn})` }, $('roads'));
      }
      [...lane[2]].forEach((colour, k) => {
        const el = svg('g', { class: 'car' }, $('cars'));
        drawCar(el, colour);
        cars.set(`${i}-${k}`, { el, lane, colour, along: 0 });
      });
      const gate = svg('rect', { ...strip(lane, -10, EDGE, CELL), rx: 12, class: 'gate', role: 'button', tabindex: 0 }, $('gates'));
      gate.addEventListener('click', () => tap(i));
      gate.addEventListener('keydown', (e) => {
        if (state.over || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        e.stopPropagation();
        tap(i);
      });
    });
  }

  function place() {
    const where = places(state);
    for (const [id, car] of cars) {
      if (where.has(id)) put(car, where.get(id));
      else put(car, 1060, 0);
    }
  }

  // The drum machine: a row for each colour, a dot for each beat it moves on.
  function drawSteps() {
    const cell = (tag, row, col, attrs = {}) => {
      const el = tag === 'svg' ? svg('svg', attrs, $('steps')) : html(tag, attrs, $('steps'));
      el.style.setProperty('--row', row);
      el.style.setProperty('--col', col);
      return el;
    };
    $('steps').replaceChildren();
    if (!state.over) cell('b', '1 / 4', 2 + (state.beat % STEPS), { class: 'now' });
    ['R', 'B', 'G'].forEach((colour, row) => {
      drawCar(cell('svg', row + 1, 1, { viewBox: '-46 -28 92 56' }), colour);
      for (let step = 1; step <= STEPS; step++) {
        const hit = Rules.movesOn(colour, step);
        const dot = cell('i', row + 1, step + 1, { class: hit ? 'hit' : '' });
        if (hit) dot.style.background = `var(--${colour})`;
      }
    });
  }

  function report() {
    const level = LEVELS[at];
    const { beat, over, sent } = state;
    drawSteps();
    // After a crash everything stays put, so Undo is where it was.
    $('beat').hidden = over === 'clear';
    $('beat').disabled = Boolean(over);
    $('next').hidden = over !== 'clear';
    $('next').textContent = at + 1 < LEVELS.length ? 'Next junction' : 'All junctions';
    $('undo').disabled = !history.length;
    [...$('gates').children].forEach((gate, i) => {
      const colour = level.lanes[i][2][sent[i]];
      gate.setAttribute('aria-disabled', String(!colour || Boolean(over)));
      gate.setAttribute('aria-label', colour ? `Send the ${NAMES[colour]} car in from the ${level.lanes[i][0]}` : 'Nobody waiting');
    });
    if (over === 'clear') status('All clear!', beat <= level.par ? `${beat} beats. Nobody could do it quicker.` : `${beat} beats. It can be done in ${level.par}.`);
    else if (over === 'crash') {
      const [a, b] = state.crash.map((id) => NAMES[cars.get(id).colour]);
      status('Crash!', a === b ? `Two ${a} cars met on beat ${beat}.` : `${a[0].toUpperCase()}${a.slice(1)} met ${b} on beat ${beat}.`);
    } else if (over === 'late') {
      const left = state.cars.length + level.lanes.reduce((n, lane, i) => n + lane[2].length - sent[i], 0);
      status('Out of beats', `${count(left, 'car is', 'cars are')} still here.`);
    } else {
      const moving = ['R', 'B', 'G'].filter((colour) => Rules.movesOn(colour, beat + 1)).map((colour) => NAMES[colour]);
      const next = `${list(moving)} ${moving.length === 1 ? 'moves' : 'move'}`;
      status(beat ? `Beat ${beat} of ${level.taps}` : `${level.taps} beats`, !beat && TIPS[at] ? TIPS[at] : `Next beat, ${next}.`);
    }
  }

  /* ---------- Taps ---------- */

  async function play(next, mine) {
    const from = new Map([...cars].map(([id, car]) => [id, car.along]));
    const to = places(next);
    const leaving = state.cars.filter((car) => !to.has(car.id)).map((car) => cars.get(car.id));
    state = next;
    if (state.over === 'clear') junctions.finish(at, state.beat); // straight away, in case you're quick to move on
    for (const colour of ['G', 'B', 'R']) if (Rules.movesOn(colour, state.beat)) sounds[colour]();
    report();
    for (const car of leaving) {
      const start = car.along;
      tween(330, (t) => { if (mine === run) put(car, mix(start, 1070, t), 1 - Math.max(0, t - .5) * 2); });
    }
    await tween(140, (t) => {
      if (mine !== run) return;
      for (const [id, along] of to) put(cars.get(id), mix(from.get(id), along, ease(t)));
    });
    if (mine !== run || !state.over) return;
    if (state.over === 'crash') await bang(mine);
    else if (state.over === 'late') sounds.late();
    else {
      sounds.clear();
      Kit.celebrate($('burst'), { x: 500, y: 500, colours: ['var(--R)', 'var(--B)', 'var(--G)', '#fff'] });
    }
  }

  function bang(mine) {
    sounds.crash();
    const pair = state.crash.map((id) => cars.get(id));
    const { x, y } = locate(pair[0].lane, pair[0].along);
    const rays = Array.from({ length: 9 }, (_, i) => Math.PI * 2 * i / 9);
    const star = svg('path', { class: 'bang' }, $('burst'));
    return tween(420, (t) => {
      if (mine !== run) { star.remove(); return; }
      const [a, b] = [46 + 40 * t, 62 + 74 * t];
      star.setAttribute('d', rays.map((r) => `M${x + Math.cos(r) * a} ${y + Math.sin(r) * a}L${x + Math.cos(r) * b} ${y + Math.sin(r) * b}`).join(''));
      star.setAttribute('opacity', 1 - t * .5);
      pair.forEach((car, i) => {
        const p = locate(car.lane, car.along);
        car.el.setAttribute('transform', `translate(${p.x} ${p.y}) rotate(${p.turn + (i ? 1 : -1) * 17 * ease(t)})`);
      });
    });
  }

  // One beat. `lane` is the queue to send a car from, or null to just let everyone move.
  async function tap(lane = null) {
    if (!state || state.over || Kit.view() !== 'play') return;
    if (busy) { if (queue.length < 4) queue.push(lane); return; }
    const level = LEVELS[at];
    const next = Rules.tap(level, state, lane);
    if (!next) { sounds.bump(); return; }
    const mine = run;
    history.push(state);
    busy = true;
    if (lane !== null) sounds.send();
    await play(next, mine);
    // Once everyone's on their way there's nothing left to decide, so the rest plays by itself.
    while (mine === run && !state.over && state.sent.every((n, i) => n === level.lanes[i][2].length)) {
      await wait(110);
      if (mine === run) await play(Rules.tap(level, state), mine);
    }
    if (mine !== run) return;
    busy = false;
    while (queue.length && !busy) tap(queue.shift()); // skips over any for an empty queue of cars
  }

  /* ---------- Junctions ---------- */

  function reset(to) {
    run += 1;
    busy = false;
    queue = [];
    state = to;
    $('burst').replaceChildren();
    place();
    report();
  }

  function open(i) {
    at = i;
    history = [];
    build();
    junctions.paint(i);
    show('play');
    reset(Rules.create(LEVELS[i]));
    if (Kit.usingTab()) $('gates').firstChild.focus();
  }

  function showJunctions() {
    run += 1;
    busy = false;
    const first = junctions.first();
    junctions.paint(first);
    $('start').textContent = `Play junction ${first + 1}`;
    show('setup');
  }

  const undo = () => { if (history.length) reset(history.pop()); };
  const onward = () => (at + 1 < LEVELS.length ? open(at + 1) : showJunctions());

  /* ---------- Controls ---------- */

  $('start').addEventListener('click', () => open(junctions.first()));
  $('next').addEventListener('click', onward);
  $('beat').addEventListener('click', () => tap());
  $('undo').addEventListener('click', undo);
  $('again').addEventListener('click', () => open(at));
  $('junctions').addEventListener('click', showJunctions);
  Kit.soundButton($('sound'));

  document.addEventListener('keydown', (e) => {
    if (Kit.view() !== 'play' || e.metaKey || e.ctrlKey || e.altKey) return;
    const onButton = e.target.closest('button, a');
    if (e.key === ' ' && !onButton) tap();
    else if (e.key === 'Enter' && !onButton && state.over === 'clear') onward();
    else if (e.key === 'z' || e.key === 'Backspace') undo();
    else if (e.key === 'r') open(at);
    else return;
    e.preventDefault();
  });

  // Something to look at behind the junction list.
  at = junctions.first();
  state = Rules.create(LEVELS[at]);
  build();
  place();
  showJunctions();
})();
