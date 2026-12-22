(() => {
  'use strict';

  const { $, svg, show, status, tween, wait, ease, mix, tone, tune, count, list } = Kit;
  const { LEVELS } = Rules;

  const YOU = '#ff6b4a';
  // Oldest crossing first.
  const SHADES = ['#4b2a73', '#5e2c7d', '#722f85', '#87338b', '#9c388d', '#b13e8d', '#c5468b', '#d85087', '#e95d83'];

  const TIPS = {
    0: 'The yellow door comes first. The others open in order.',
    1: 'Think about the doors after this one, too.',
    6: 'New: forgive an earlier path and its wall disappears. You can do that once.',
  };

  const sounds = {
    step: () => tone(300 + 14 * state.trail.length, 340 + 14 * state.trail.length, .05, { gain: .07 }),
    back: () => tone(300, 250, .05, { gain: .06 }),
    bump: () => tone(130, 100, .08, { type: 'triangle', gain: .14 }),
    door: () => tune([392, 523], .09, .2, { type: 'triangle' }),
    forgive: () => tune([523, 659, 880], .1, .4, { gain: .08 }),
    trapped: () => tune([262, 220, 175], .15, .3, { type: 'triangle' }),
    out: () => tune([523, 659, 784, 1047], .12, .3, { type: 'triangle' }),
  };

  let at = 0; // which room
  let state = null;
  let history = []; // the state at the start of each crossing, and before each forgiven path
  let me = null;
  let size = 0; // of one square
  let goal = null; // the square you're walking towards
  let walking = false;
  let picked = -1; // which path is about to be forgiven, or -1 when you aren't choosing

  const rooms = Kit.levels('past-me', LEVELS.length, open);

  /* ---------- Drawing ---------- */

  const spot = (cell) => ({ x: (cell % state.room.size + .5) * size, y: (Math.floor(cell / state.room.size) + .5) * size });
  const halfway = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const line = (points) => `M${points.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}`;

  function build() {
    const { room } = state;
    size = 1000 / room.size;
    for (const id of ['floor', 'doors', 'paths', 'trail', 'me', 'burst']) $(id).replaceChildren();
    svg('rect', { width: 1000, height: 1000, class: 'floor' }, $('floor'));
    for (let i = 1; i < room.size; i++) {
      svg('path', { d: `M${i * size} 0V1000M0 ${i * size}H1000`, class: 'line' }, $('floor'));
    }
    for (const c of room.pillars) {
      const { x, y } = spot(c);
      svg('rect', { x: x - size / 2, y: y - size / 2, width: size + .5, height: size + .5, class: 'pillar' }, $('floor'));
    }
    room.doors.forEach((c, i) => {
      const { x, y } = spot(c);
      const g = svg('g', { class: 'door', transform: `translate(${x} ${y})` }, $('doors'));
      const w = size * .29;
      svg('path', { d: `M${-w} ${size * .37}V${-size * .08}a${w} ${w} 0 0 1 ${w * 2} 0V${size * .37}Z` }, g);
      svg('text', { y: size * .16, style: `font-size:${size * .36}px`, text: i + 1 }, g);
    });
    me = Kit.person($('me'), YOU, size * .32);
  }

  // The wall left by one crossing. It runs up to the walls on either side of it, if they're still there.
  function wall(i) {
    const path = state.paths[i];
    const before = state.paths[i - 1];
    const after = i + 1 < state.paths.length ? state.paths[i + 1] : [state.trail[0]];
    const points = path.map(spot);
    if (before && before.length) points.unshift(halfway(spot(before[before.length - 1]), points[0]));
    if (after.length) points.push(halfway(points[points.length - 1], spot(after[0])));
    if (points.length === 1) points.push(points[0]);
    return line(points);
  }

  function draw() {
    const { room, paths, trail, cut } = state;
    $('paths').replaceChildren();
    paths.forEach((path, i) => {
      if (!path.length) return;
      const el = svg('path', { d: wall(i), class: `past${i === picked ? ' picked' : ''}`, 'stroke-width': size * .76, 'data-path': i }, $('paths'));
      el.style.stroke = i === picked ? '' : SHADES[Math.round(i * (SHADES.length - 1) / Math.max(1, room.doors.length - 1))];
      // Past you is still in there, looking out.
      const eyes = svg('g', { transform: `translate(${spot(path[0]).x} ${spot(path[0]).y})`, 'pointer-events': 'none' }, $('paths'));
      for (const side of [-1, 1]) {
        svg('circle', { cx: side * size * .1, r: size * .066, fill: '#fff', opacity: .75 }, eyes);
        svg('circle', { cx: side * size * .1, r: size * .03, fill: 'var(--ink)' }, eyes);
      }
    });
    $('trail').replaceChildren();
    if (trail.length > 1) svg('path', { d: line(trail.map(spot)), class: 'trail', 'stroke-width': size * .3 }, $('trail'));
    [...$('doors').children].forEach((el, i) => {
      el.toggleAttribute('hidden', i < paths.length);
      el.classList.toggle('now', i === paths.length);
      el.classList.toggle('cut', cut.includes(i + 1));
    });
    $('board').classList.toggle('forgiving', picked >= 0);
  }

  let gliding = 0;
  function glide(ms = 70) {
    const id = ++gliding;
    const from = { x: me.x, y: me.y };
    const to = spot(state.me);
    return tween(ms, (t) => { if (id === gliding) me.at(mix(from.x, to.x, t), mix(from.y, to.y, t)); });
  }

  // Grows the newest wall out of the line you just walked.
  function harden() {
    const last = [...$('paths').querySelectorAll('.past')].pop();
    if (!last) return;
    tween(340, (t) => {
      last.setAttribute('stroke-width', size * mix(.3, .76, ease(t)));
      last.style.stroke = t < .35 ? YOU : '';
      if (t >= .35) last.style.stroke = SHADES[Math.round((state.paths.length - 1) * (SHADES.length - 1) / Math.max(1, state.room.doors.length - 1))];
    });
  }

  function report() {
    const { room, paths, over, stuck, cut, forgives } = state;
    const level = LEVELS[at];
    $('forgive').hidden = !level.forgives || over === 'out';
    $('forgive').disabled = !forgives || Boolean(over) || !paths.some((p) => p.length);
    $('forgive').textContent = picked >= 0 ? 'Keep them all' : 'Forgive a path';
    $('next').hidden = over !== 'out';
    $('next').textContent = at + 1 < LEVELS.length ? 'Next room' : 'All rooms';
    $('main-actions').hidden = $('forgive').hidden && $('next').hidden;
    $('undo').disabled = !history.length && state.trail.length < 2;
    const doors = `Door${cut.length === 1 ? '' : 's'} ${list(cut)}`;
    if (over === 'out') status('You’re out!', `${count(room.doors.length, 'door')}, and not one wall too many.`);
    else if (over) status('You’ve walled yourself in', cut.length ? `${doors} can’t be reached any more.` : `There’s no way to door ${paths.length + 1}.`);
    else if (picked >= 0) status('Which one?', 'Tap the path you want to forgive.');
    else if (stuck) status('No way through', 'Forgive an earlier path to open one.');
    else if (cut.length) status(`Head for door ${paths.length + 1}`, `${doors} ${cut.length === 1 ? 'is' : 'are'} walled off. You’ll have to forgive a path.`);
    else if (!paths.length && TIPS[at]) status(`Room ${at + 1}`, TIPS[at]);
    else status(`Head for door ${paths.length + 1}`, paths.length + 1 < room.doors.length ? `Then ${count(room.doors.length - paths.length - 1, 'more door')}.` : 'It’s the last one.');
  }

  /* ---------- Walking ---------- */

  // One step to a neighbouring square. Returns false if the way is blocked.
  function step(cell) {
    const next = Rules.walk(state, cell);
    if (!next) return false;
    const { me: from, room } = state;
    const dir = { [-room.size]: 'up', [room.size]: 'down', '-1': 'left', 1: 'right' }[cell - from];
    const before = state;
    const arrived = next.paths.length > state.paths.length;
    if (arrived) history.push({ ...before, me: before.trail[0], trail: [before.trail[0]] });
    const back = !arrived && next.trail.length < state.trail.length;
    state = next;
    me.look(dir);
    draw();
    glide();
    if (!arrived) {
      sounds[back ? 'back' : 'step']();
      $('undo').disabled = !history.length && state.trail.length < 2;
      return true;
    }
    goal = null;
    harden();
    report();
    if (state.over === 'out') {
      sounds.out();
      rooms.finish(at, 1);
      Kit.celebrate($('burst'), { ...spot(state.me), colours: [YOU, 'var(--accent)', SHADES[8]], reach: 520 });
    } else sounds[state.over || state.stuck ? 'trapped' : 'door']();
    return true;
  }

  const beside = (dir) => {
    const [x, y] = Kit.HEADING[dir];
    const col = (state.me % state.room.size) + x;
    const row = Math.floor(state.me / state.room.size) + y;
    return col < 0 || row < 0 || col >= state.room.size || row >= state.room.size ? null : row * state.room.size + col;
  };

  // Tries to get one step closer to a square: back along your own line if it's on it, otherwise the longer way round first.
  function closer(cell) {
    const { trail, room } = state;
    if (trail.includes(cell)) return step(trail[trail.length - 2]);
    const dx = (cell % room.size) - (state.me % room.size);
    const dy = Math.floor(cell / room.size) - Math.floor(state.me / room.size);
    const across = dx && beside(dx > 0 ? 'right' : 'left');
    const along = dy && beside(dy > 0 ? 'down' : 'up');
    const tries = Math.abs(dx) > Math.abs(dy) ? [across, along] : [along, across];
    // Stepping back is only for going back on purpose.
    return tries.some((c) => typeof c === 'number' && c !== trail[trail.length - 2] && (dx || dy) && Rules.neighbours(room.size, state.me).includes(c) && step(c));
  }

  async function head(cell) {
    goal = cell;
    if (walking) return;
    walking = true;
    while (goal !== null && state.me !== goal && !state.over) {
      if (!closer(goal)) { goal = null; break; }
      await wait(Kit.reduced.matches ? 0 : 48);
    }
    walking = false;
  }

  /* ---------- Forgiving ---------- */

  function choose(on) {
    picked = on ? state.paths.findLastIndex((p) => p.length) : -1;
    draw();
    report();
  }

  async function forgive(i) {
    const next = Rules.forgive(state, i);
    if (!next) return;
    history.push(state);
    const el = $('paths').querySelector(`[data-path="${i}"]`);
    picked = -1;
    $('board').classList.remove('forgiving');
    sounds.forgive();
    state = next;
    report();
    const mine = state;
    await tween(360, (t) => { el.style.opacity = 1 - t; el.style.strokeWidth = `${size * mix(.76, 1.1, t)}px`; });
    if (state === mine) draw();
  }

  /* ---------- Rooms ---------- */

  function reset(to) {
    state = to;
    goal = null;
    picked = -1;
    draw();
    me.look();
    glide(130);
    report();
  }

  function open(i) {
    at = i;
    history = [];
    goal = null;
    picked = -1;
    state = Rules.create(LEVELS[i]);
    build();
    const { x, y } = spot(state.me);
    me.at(x, y);
    rooms.paint(i);
    show('play');
    draw();
    report();
  }

  function showRooms() {
    goal = null;
    const first = rooms.first();
    rooms.paint(first);
    $('start').textContent = `Play room ${first + 1}`;
    show('setup');
  }

  function undo() {
    if (state.trail.length > 1) reset({ ...state, me: state.trail[0], trail: [state.trail[0]] });
    else if (history.length) reset(history.pop());
  }
  const onward = () => (at + 1 < LEVELS.length ? open(at + 1) : showRooms());

  /* ---------- Controls ---------- */

  $('start').addEventListener('click', () => open(rooms.first()));
  $('next').addEventListener('click', onward);
  $('forgive').addEventListener('click', () => choose(picked < 0));
  $('undo').addEventListener('click', undo);
  $('again').addEventListener('click', () => open(at));
  $('rooms').addEventListener('click', showRooms);
  Kit.soundButton($('sound'));

  const cellAt = (e) => {
    const point = Kit.pointIn($('board'), e);
    const n = state.room.size;
    const col = Math.min(n - 1, Math.max(0, Math.floor(point.x / size)));
    const row = Math.min(n - 1, Math.max(0, Math.floor(point.y / size)));
    return row * n + col;
  };

  let dragging = false;
  $('board').style.touchAction = 'none';
  $('board').addEventListener('pointerdown', (e) => {
    if (Kit.view() !== 'play' || state.over) return;
    if (picked >= 0) {
      const i = state.paths.findIndex((p) => p.includes(cellAt(e)));
      if (i >= 0) forgive(i);
      return;
    }
    $('board').setPointerCapture(e.pointerId);
    dragging = true;
    const doors = state.paths.length;
    head(cellAt(e)).then(() => { if (state.paths.length !== doors) dragging = false; });
  });
  $('board').addEventListener('pointermove', (e) => {
    if (!dragging || state.over) return;
    const doors = state.paths.length;
    // Reaching a door ends the drag, so you can't overshoot into the next crossing.
    head(cellAt(e)).then(() => { if (state.paths.length !== doors) dragging = false; });
  });
  for (const type of ['pointerup', 'pointercancel']) $('board').addEventListener(type, () => { dragging = false; });

  document.addEventListener('keydown', (e) => {
    if (Kit.view() !== 'play') return;
    const dir = Kit.direction(e);
    const onButton = e.target.closest('button, a');
    if (dir && picked >= 0) {
      const left = state.paths.flatMap((p, i) => (p.length ? [i] : []));
      const step = dir === 'left' || dir === 'up' ? -1 : 1;
      picked = left[(left.indexOf(picked) + step + left.length) % left.length];
      draw();
    } else if (dir) {
      goal = null;
      const cell = beside(dir);
      if (!state.over && (cell === null || !step(cell))) { me.look(dir); sounds.bump(); }
    } else if (e.metaKey || e.ctrlKey || e.altKey) return;
    else if (e.key === 'Enter' && !onButton && picked >= 0) forgive(picked);
    else if (e.key === 'Enter' && !onButton && state.over === 'out') onward();
    else if (e.key === 'Escape' && picked >= 0) choose(false);
    else if (e.key === 'z' || e.key === 'Backspace') undo();
    else if (e.key === 'r') open(at);
    else return;
    e.preventDefault();
  });

  // Something to look at behind the room list.
  state = Rules.create(LEVELS[rooms.first()]);
  build();
  draw();
  const { x, y } = spot(state.me);
  me.at(x, y);
  showRooms();
})();
