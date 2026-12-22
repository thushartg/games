(() => {
  'use strict';

  const { $, svg, show, status, mix, tone, tune, count } = Kit;
  const { SIZE, PER_MEAL } = Rules;
  const CELL = 1000 / SIZE;
  const THICK = CELL * .74;
  const SPEEDS = { slow: 210, normal: 160, fast: 115 }; // milliseconds between moves

  const sounds = {
    turn: () => tone(260, 280, .03, { gain: .04 }),
    crash: () => tone(240, 55, .45, { type: 'sawtooth', gain: .09 }),
    win: () => tune([523, 659, 784, 1047], .12, .3, { type: 'triangle' }),
  };

  let state = null;
  let speed = 'normal';
  let mode = 'ready'; // 'ready' until the first turn, then 'moving', 'paused' or 'over'
  let turns = []; // directions pressed but not used yet
  let last = 0; // when the latest move happened
  let elapsed = 0; // milliseconds spent moving
  let parts = null;

  /* ---------- Drawing ---------- */

  const spot = (cell) => ({ x: (cell % SIZE + .5) * CELL, y: (Math.floor(cell / SIZE) + .5) * CELL });
  const line = (points) => `M${points.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}`;
  const between = (a, b, t) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) });

  for (let c = 0; c < SIZE * SIZE; c++) {
    svg('rect', { x: (c % SIZE) * CELL, y: Math.floor(c / SIZE) * CELL, width: CELL + .5, height: CELL + .5, class: c % 2 ? 'tile-alt' : 'tile' }, $('floor'));
  }

  function build() {
    for (const id of ['skins', 'food', 'snake', 'burst']) $(id).replaceChildren();
    $('snake').classList.remove('crashed');
    const rest = svg('path', { class: 'rest', 'stroke-width': THICK }, $('snake'));
    const keep = svg('path', { class: 'keep', 'stroke-width': THICK }, $('snake'));
    const head = svg('g', {}, $('snake'));
    svg('circle', { r: THICK / 2, class: 'dot' }, head);
    for (const side of [-1, 1]) {
      svg('circle', { cx: 9, cy: side * 13, r: 9, fill: '#fff' }, head);
      svg('circle', { cx: 12, cy: side * 13, r: 4.5, fill: '#0a2f27' }, head);
    }
    parts = { rest, keep, head };
    placeFood();
  }

  function placeFood() {
    $('food').replaceChildren();
    if (state.food === null) return;
    const { x, y } = spot(state.food);
    svg('circle', { cx: x, cy: y, r: CELL * .3, class: 'food' }, $('food'));
  }

  // A piece of shed skin, which is wall from now on.
  function addSkin(cells) {
    const g = svg('g', { class: 'skin' }, $('skins'));
    const d = line(cells.length > 1 ? cells.map(spot) : [spot(cells[0]), spot(cells[0])]);
    svg('path', { d, class: 'hide', 'stroke-width': THICK }, g);
    svg('path', { d, class: 'scales', 'stroke-width': THICK * .42 }, g);
  }

  // Draws the snake partway (0 to 1) through its latest move.
  function draw(t) {
    const { body, left, dir, pressed } = state;
    const points = body.map(spot);
    if (body.length > 1 && !pressed && mode !== 'ready') points[0] = between(spot(body[1]), points[0], t);
    if (left !== null && body.length > 1) points.push(between(spot(left), points[points.length - 1], t));
    const d = line(points.length > 1 ? points : [points[0], points[0]]);
    parts.rest.setAttribute('d', d);
    parts.keep.setAttribute('d', d);
    // The dark part stops where the piece that comes off next begins.
    const staying = Math.max(1, body.length - PER_MEAL);
    parts.keep.setAttribute('stroke-dasharray', `${Math.max(.1, (staying - .5) * CELL)} 99999`);
    const angle = { right: 0, down: 90, left: 180, up: -90 }[dir];
    parts.head.setAttribute('transform', `translate(${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}) rotate(${angle})`);
  }

  const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;
  const bestTime = () => Kit.load(`shed-best-${speed}`, null);

  function report() {
    const length = state.body.length;
    const meals = Math.ceil((length - 1) / PER_MEAL);
    $('best').textContent = bestTime() === null ? 'None yet' : seconds(bestTime());
    if (mode === 'ready') status(`${length} squares long`, Kit.touch.matches ? 'Swipe to set off.' : 'Press an arrow key to set off.');
    else if (mode === 'paused') status('Paused', Kit.touch.matches ? 'Tap the button to carry on.' : 'Press space to carry on.');
    else if (mode === 'moving') status(`${count(length, 'square')} long`, `${count(meals, 'meal')} to go`);
    $('pause').textContent = mode === 'paused' ? 'Carry on' : 'Pause';
    $('pause').hidden = mode === 'over' || mode === 'ready';
    $('again').hidden = mode !== 'over';
  }

  /* ---------- Moving ---------- */

  function move() {
    const before = state;
    state = Rules.tick(state, turns.shift() || null);
    if (state.skins.length > before.skins.length) {
      const pitch = 300 * 2 ** (state.skins.length / 12); // a little higher with every meal
      tone(pitch, pitch * 1.5, .16, { type: 'triangle', gain: .13 });
      addSkin(state.skins[state.skins.length - 1]);
      placeFood();
      report();
    }
    if (state.over) finish();
  }

  function frame(now) {
    if (mode !== 'moving') return;
    const pace = SPEEDS[speed];
    if (now - last > pace * 3) last = now - pace; // after a hiccup, carry on rather than catch up
    while (now - last >= pace && mode === 'moving') {
      last += pace;
      elapsed += pace;
      move();
    }
    if (mode !== 'moving') return;
    draw((now - last) / pace);
    $('time').textContent = seconds(elapsed);
    requestAnimationFrame(frame);
  }

  function go() {
    mode = 'moving';
    last = performance.now() - SPEEDS[speed]; // move straight away
    report();
    requestAnimationFrame(frame);
  }

  function steer(dir) {
    if (!state || Kit.view() !== 'play' || mode === 'over' || mode === 'paused') return;
    const heading = turns.length ? turns[turns.length - 1] : state.dir;
    if (dir === Rules.OPPOSITE[heading]) return;
    if (dir !== heading && turns.length < 2) { turns.push(dir); sounds.turn(); }
    if (mode === 'ready') go();
  }

  function pause(on = mode === 'moving') {
    if (on && mode === 'moving') { mode = 'paused'; report(); } else if (!on && mode === 'paused') go();
  }

  /* ---------- Start and finish ---------- */

  function finish() {
    mode = 'over';
    draw(1);
    $('time').textContent = seconds(elapsed);
    const best = bestTime();
    if (state.over === 'won') {
      if (best === null || elapsed < best) Kit.save(`shed-best-${speed}`, elapsed);
      sounds.win();
      Kit.celebrate($('burst'), { ...spot(state.body[0]), colours: ['#ff6b4a', '#6db39f', '#0a3a30'] });
      report();
      status('Down to a dot!', best !== null && elapsed < best ? 'That’s your best time yet.' : 'You made it.');
      $('again').textContent = 'Play again';
    } else {
      sounds.crash();
      $('snake').classList.add('crashed');
      report();
      status('Stuck!', state.skins.length ? `You were down to ${count(state.body.length, 'square')}.` : 'You hadn’t eaten a thing.');
      $('again').textContent = 'Try again';
    }
  }

  function start() {
    state = Rules.create();
    mode = 'ready';
    turns = [];
    elapsed = 0;
    $('time').textContent = seconds(0);
    build();
    draw(1);
    report();
    show('play');
  }

  /* ---------- Controls ---------- */

  $('setup').addEventListener('submit', (e) => {
    e.preventDefault();
    speed = new FormData(e.target).get('speed');
    start();
  });
  $('again').addEventListener('click', start);
  $('pause').addEventListener('click', () => pause());
  $('new-game').addEventListener('click', () => {
    if (mode === 'moving') mode = 'paused';
    show('setup');
  });
  Kit.soundButton($('sound'));
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });

  document.addEventListener('keydown', (e) => {
    if (Kit.view() !== 'play') return;
    const dir = Kit.direction(e);
    const onButton = e.target.closest('button, a');
    if (dir) steer(dir);
    else if (e.key === ' ' && !onButton) { if (mode === 'over') start(); else pause(); }
    else if (e.key === 'Enter' && !onButton && mode === 'over') start();
    else return;
    e.preventDefault();
  });
  Kit.onSwipe(document.querySelector('.game'), steer, { distance: 18, repeat: true });

  // Something to look at behind the setup panel.
  state = Rules.create();
  build();
  draw(1);
})();
