(() => {
  'use strict';

  const { $, svg, show, status, tween, wait, ease, mix, tone, tune, count } = Kit;
  const { SIZE, LEVELS } = Rules;
  const CELL = 124; // the room is 7 squares of this, which leaves a strip on the right for Sharadi
  const TOP = 66;
  const WIDTH = SIZE * CELL;
  const PERCH = 938; // how far across Sharadi is

  const TIPS = {
    0: 'Sharadi looks along the dashed row next.',
    1: 'A saw can’t move while it’s being looked at.',
    6: 'New: Psst! makes Sharadi look at your row. You get one move to clear out first.',
  };

  const sounds = {
    step: () => tone(420, 500, .06, { gain: .09 }),
    look: () => tone(150, 190, .14, { gain: .05 }),
    seen: () => tone(620, 480, .16, { gain: .08 }),
    psst: () => [0, .16].forEach((delay) => tone(2600, 1900, .11, { type: 'sawtooth', gain: .025, delay })),
    bump: () => tone(130, 100, .08, { type: 'triangle', gain: .14 }),
    caught: () => tone(260, 60, .4, { type: 'sawtooth', gain: .09 }),
    out: () => tune([523, 659, 784], .11, .28, { type: 'triangle' }),
  };

  let at = 0; // which room
  let state = null;
  let history = []; // the state before each choice, for Undo
  let busy = false;
  let queue = []; // moves made while the last one was still happening
  let run = 0; // goes up whenever the room is reset, so anything still moving knows to stop
  let me = null;
  let saws = [];
  let lamp = null; // the light as drawn: { x, y }
  const sharadi = Kit.sharadi($('bodies'), $('heads'), { height: 172, half: 25 });

  const rooms = Kit.levels('side-eye', LEVELS.length, open);

  /* ---------- Drawing ---------- */

  const spot = (cell) => ({ x: (cell % SIZE + .5) * CELL, y: TOP + (Math.floor(cell / SIZE) + .5) * CELL });

  // The corner of the light: how far along the row it reaches, and which row it's on.
  function reach(gaze) {
    const cells = Rules.lit({ room: state.room, gaze });
    return { x: (SIZE - cells.length) * CELL, y: TOP + gaze.row * CELL };
  }

  function shine({ x, y }) {
    lamp = { x, y };
    const beam = $('light').firstChild;
    beam.setAttribute('x', x);
    beam.setAttribute('y', y);
    beam.setAttribute('width', Math.max(0, WIDTH - x));
    const height = y + CELL / 2;
    sharadi.draw(Kit.hang({ x: PERCH, y: height }, { x: PERCH, y: 1080 }, 15));
  }

  function build() {
    for (const id of ['floor', 'light', 'things', 'saws', 'me', 'burst']) $(id).replaceChildren();
    for (let c = 0; c < SIZE * SIZE; c++) {
      const { x, y } = spot(c);
      svg('rect', { x: x - CELL / 2, y: y - CELL / 2, width: CELL + .5, height: CELL + .5, class: c % 2 ? 'tile-alt' : 'tile' }, $('floor'));
    }
    svg('rect', { height: CELL, class: 'beam' }, $('light'));
    svg('rect', { height: CELL - 12, rx: 12, class: 'next' }, $('light'));

    const door = spot(state.room.door);
    svg('path', { d: `M${door.x - 34} ${door.y + 46}V${door.y - 12}a34 34 0 0 1 68 0V${door.y + 46}Z`, fill: 'var(--pole)' }, $('things'));
    svg('circle', { cx: door.x + 17, cy: door.y + 8, r: 6, fill: 'var(--pole-shade)' }, $('things'));
    for (const c of state.room.pillars) {
      const { x, y } = spot(c);
      svg('rect', { x: x - CELL / 2, y: y - CELL / 2, width: CELL + .5, height: CELL + .5, class: 'pillar' }, $('things'));
    }
    for (const track of state.room.saws) {
      const a = spot(track[0]);
      const b = spot(track[track.length - 1]);
      svg('path', { d: `M${a.x} ${a.y}L${b.x} ${b.y}`, class: 'track' }, $('things'));
    }
    saws = state.saws.map(() => {
      const el = svg('g', { class: 'saw' }, $('saws'));
      const pointer = svg('path', { d: 'M50 -13L68 0L50 13Z' }, el);
      const blade = svg('g', { class: 'blade' }, el);
      const teeth = Array.from({ length: 24 }, (_, i) => {
        const r = i % 2 ? 34 : 47;
        const angle = Math.PI * (i + (i % 2 ? .75 : 0)) / 12;
        return `${(Math.cos(angle) * r).toFixed(1)} ${(Math.sin(angle) * r).toFixed(1)}`;
      });
      svg('path', { d: `M${teeth.join('L')}Z` }, blade);
      svg('circle', { r: 12, class: 'hub' }, blade);
      return { el, pointer };
    });
    me = Kit.person($('me'), Kit.COLOURS[0], 40);
  }

  // Puts everything where the rules say it is.
  function place() {
    const seen = Rules.lit(state);
    const p = spot(state.me);
    me.at(p.x, p.y);
    me.el.classList.toggle('frozen', seen.includes(state.me));
    saws.forEach(({ el, pointer }, i) => {
      const cell = Rules.sawCell(state, i);
      const s = spot(cell);
      el.setAttribute('transform', `translate(${s.x} ${s.y})`);
      el.classList.toggle('frozen', seen.includes(cell));
      // The little arrow shows which way it goes next.
      const track = state.room.saws[i];
      const next = spot(track[Rules.nextSaw(state.saws[i], track).at]);
      pointer.setAttribute('transform', `rotate(${Math.atan2(next.y - s.y, next.x - s.x) * 180 / Math.PI})`);
    });
    shine(reach(state.gaze));
    const next = reach(Rules.nextGaze(state.gaze));
    const box = $('light').lastChild;
    box.setAttribute('x', next.x + 6);
    box.setAttribute('y', next.y + 6);
    box.setAttribute('width', Math.max(0, WIDTH - next.x - 12));
    box.toggleAttribute('hidden', next.x >= WIDTH || Boolean(state.over));
  }

  function report() {
    const level = LEVELS[at];
    // After you're caught everything stays put, so Undo is where it was.
    $('psst').hidden = !level.psst || state.over === 'out';
    $('psst').disabled = !state.psst || Boolean(state.over);
    $('wait').hidden = state.over === 'out';
    $('wait').disabled = Boolean(state.over);
    $('undo').disabled = !history.length;
    $('next').hidden = state.over !== 'out';
    if (state.over === 'out') {
      status(`Out in ${count(state.turn, 'turn')}`, state.turn <= level.best ? 'Nobody could do it quicker.' : `The quickest way takes ${level.best}.`);
      $('next').textContent = at + 1 < LEVELS.length ? 'Next room' : 'All rooms';
    } else if (state.over === 'caught') status('The saw got you', 'Undo, or start again.');
    else if (Rules.frozen(state)) status('Sharadi sees you', 'You can’t move until the stare moves on.');
    else if (state.gaze.heard !== null) status('Psst!', 'Sharadi looks at that row next. Don’t be there.');
    else status(`Room ${at + 1}`, state.turn || !TIPS[at] ? `Turn ${state.turn + 1}` : TIPS[at]);
  }

  /* ---------- Turns ---------- */

  async function advance(next, action, mine) {
    const from = spot(state.me);
    const to = spot(next.me);
    const paths = state.saws.map((_, i) => [spot(Rules.sawCell(state, i)), spot(Rules.sawCell(next, i))]);
    const wasSeen = Rules.frozen(state);
    state = next;
    if (state.over === 'out') rooms.finish(at, state.turn); // straight away, in case you're quick to move on
    me.look(action);
    if (from.x !== to.x || from.y !== to.y) sounds.step();
    await tween(130, (t) => {
      if (mine !== run) return;
      me.at(mix(from.x, to.x, t), mix(from.y, to.y, t));
      paths.forEach(([a, b], i) => saws[i].el.setAttribute('transform', `translate(${mix(a.x, b.x, t)} ${mix(a.y, b.y, t)})`));
    });
    if (mine !== run) return;

    if (state.over === 'caught') {
      sounds.caught();
      await tween(380, (t) => { if (mine === run) me.at(to.x + Math.sin(t * 40) * 9 * (1 - t), to.y, 1 - t * .35); });
    } else if (state.over === 'out') {
      sounds.out();
      Kit.celebrate($('burst'), { ...to, colours: [Kit.COLOURS[0], 'var(--pole)'], reach: 420 });
      await tween(260, (t) => { if (mine === run) me.at(to.x, to.y, 1 - t); });
    } else {
      const was = lamp;
      const will = reach(state.gaze);
      if (was.y !== will.y) sounds.look();
      await tween(150, (t) => { if (mine === run) shine({ x: mix(was.x, will.x, ease(t)), y: mix(was.y, will.y, ease(t)) }); });
      if (mine !== run) return;
      place();
      if (!wasSeen && Rules.frozen(state)) sounds.seen();
    }
    if (mine === run) report();
  }

  async function act(action) {
    if (!state || state.over || Kit.view() !== 'play') return;
    if (busy) { if (queue.length < 2) queue.push(action); return; }
    const next = Rules.step(state, action);
    if (!next) { me.look(action); sounds.bump(); return; }
    const mine = run;
    history.push(state);
    busy = true;
    if (action === 'psst') whistle();
    await advance(next, action, mine);
    // While Sharadi is looking at you there's nothing to choose, so time passes by itself.
    while (mine === run && !state.over && Rules.frozen(state)) {
      await wait(200);
      if (mine === run) await advance(Rules.step(state, 'wait'), null, mine);
    }
    if (mine !== run) return;
    busy = false;
    while (queue.length && !busy) act(queue.shift()); // skips over any that turn out to be blocked
  }

  function whistle() {
    sounds.psst();
    const { x, y } = spot(state.me);
    const ring = svg('circle', { cx: x, cy: y, class: 'whistle' }, $('burst'));
    tween(620, (t) => {
      ring.setAttribute('r', 40 + 150 * t);
      ring.setAttribute('opacity', 1 - t);
    }).then(() => ring.remove());
  }

  function reset(to) {
    run += 1;
    busy = false;
    queue = [];
    state = to;
    me.look();
    place();
    if (state.over === 'caught') me.at(me.x, me.y, .65);
    report();
  }

  function open(i) {
    at = i;
    history = [];
    state = Rules.create(LEVELS[i]);
    build();
    rooms.paint(i);
    show('play');
    reset(state);
  }

  function showRooms() {
    run += 1;
    busy = false;
    const first = rooms.first();
    rooms.paint(first);
    $('start').textContent = `Play room ${first + 1}`;
    show('setup');
  }

  /* ---------- Controls ---------- */

  const undo = () => { if (history.length) reset(history.pop()); };
  const onward = () => (at + 1 < LEVELS.length ? open(at + 1) : showRooms());

  $('start').addEventListener('click', () => open(rooms.first()));
  $('next').addEventListener('click', onward);
  $('psst').addEventListener('click', () => act('psst'));
  $('wait').addEventListener('click', () => act('wait'));
  $('undo').addEventListener('click', undo);
  $('again').addEventListener('click', () => open(at));
  $('rooms').addEventListener('click', showRooms);
  Kit.soundButton($('sound'));

  document.addEventListener('keydown', (e) => {
    if (Kit.view() !== 'play') return;
    const dir = Kit.direction(e);
    const onButton = e.target.closest('button, a');
    if (dir) act(dir);
    else if (e.metaKey || e.ctrlKey || e.altKey) return;
    else if (e.key === ' ' && !onButton) act('wait');
    else if (e.key === 'Enter' && !onButton && state.over === 'out') onward();
    else if (e.key === 'p') act('psst');
    else if (e.key === 'z' || e.key === 'Backspace') undo();
    else if (e.key === 'r') open(at);
    else return;
    e.preventDefault();
  });

  Kit.onSwipe(document.querySelector('.game'), act, {
    tap(e) {
      if (state.over || !$('board').contains(e.target)) return;
      const point = Kit.pointIn($('board'), e);
      const here = spot(state.me);
      const dx = point.x - here.x;
      const dy = point.y - here.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < CELL / 2) act('wait');
      else if (Math.abs(dx) > Math.abs(dy)) act(dx > 0 ? 'right' : 'left');
      else act(dy > 0 ? 'down' : 'up');
    },
  });

  // Something to look at behind the room list.
  state = Rules.create(LEVELS[rooms.first()]);
  build();
  place();
  showRooms();
})();
