(() => {
  'use strict';

  /* ---------- Board data ---------- */

  // Sharadi: head square -> tail square. Poles: foot -> top.
  const SHARADIS = { 94: 33, 83: 45, 70: 49, 41: 19, 36: 4, 29: 10 };
  const POLES = { 8: 26, 9: 34, 18: 63, 35: 75, 65: 86, 69: 92 };
  const LAST = 100;
  const CELL = 100;
  const COLOURS = ['#d42c58', '#0b8f69', '#8347dc', '#dc5a12'];
  const FACE = { src: 'assets/sharadi.png', w: 86, h: 115 };

  /* ---------- Helpers ---------- */

  const $ = (id) => document.getElementById(id);
  const NS = 'http://www.w3.org/2000/svg';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  function svg(tag, attrs = {}, parent) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    if (parent) parent.append(el);
    return el;
  }

  // Centre of a square. Rows alternate direction, starting bottom left.
  function centre(n) {
    const row = Math.floor((n - 1) / 10);
    const i = (n - 1) % 10;
    const col = row % 2 ? 9 - i : i;
    return { x: col * CELL + 50, y: (9 - row) * CELL + 50 };
  }

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // Calls draw(0..1) over ms. Finishes at once if the tab is hidden or motion is reduced.
  function tween(ms, draw) {
    return new Promise((resolve) => {
      if (document.hidden || reduced.matches) { draw(1); resolve(); return; }
      const start = performance.now();
      let raf = 0;
      const finish = () => { document.removeEventListener('visibilitychange', onHide); draw(1); resolve(); };
      const onHide = () => { if (document.hidden) { cancelAnimationFrame(raf); finish(); } };
      const step = (now) => {
        const t = Math.max(0, (now - start) / ms);
        if (t >= 1) { finish(); return; }
        draw(t);
        raf = requestAnimationFrame(step);
      };
      document.addEventListener('visibilitychange', onHide);
      raf = requestAnimationFrame(step);
    });
  }

  const easeInOut = (t) => (t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

  /* ---------- Drawing the board ---------- */

  const faceCentre = (n) => { const c = centre(n); return { x: c.x, y: c.y - 14 }; };

  // The line a Sharadi's body follows, from face (t = 0) to tail tip (t = 1).
  function bodyLine(head, tail) {
    const a = faceCentre(head);
    const b = centre(tail);
    const waves = Math.max(1, Math.round((b.y - a.y) / 210));
    return (t) => {
      const settle = t * t * (3 - 2 * t);
      const sway = Math.min(1, t * 3) * (1 - .35 * t) * 27 * Math.sin(2 * Math.PI * waves * t);
      return { x: a.x + (b.x - a.x) * settle + sway, y: a.y + (b.y - a.y) * t };
    };
  }

  function drawCells() {
    const g = $('cells');
    const clip = svg('clipPath', { id: 'sheet' }, $('defs'));
    svg('rect', { width: 1000, height: 1000, rx: 26 }, clip);
    const sheet = svg('g', { 'clip-path': 'url(#sheet)' }, g);
    for (let n = 1; n <= LAST; n++) {
      const { x, y } = centre(n);
      const box = { x: x - 50, y: y - 50, width: 100.5, height: 100.5 };
      if (n === LAST) {
        svg('rect', { ...box, class: 'cell-last' }, sheet);
        svg('text', { x, y: y + 14, class: 'cell-last-num' }, g).textContent = n;
      } else {
        const alt = ((x + y) / CELL) % 2 === 0;
        svg('rect', { ...box, fill: alt ? 'var(--tile)' : 'var(--tile-alt)' }, sheet);
        svg('text', { x: x - 41, y: y + 41, class: 'cell-num' }, g).textContent = n;
      }
    }
  }

  function drawPole(foot, top) {
    const a = centre(foot);
    const b = centre(top);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const angle = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI + 90;
    // Drawn upright from (0,0) to (0,-len), then turned into place.
    const g = svg('g', { transform: `translate(${a.x} ${a.y}) rotate(${angle})` }, $('poles'));
    svg('title', {}, g).textContent = `Pole from ${foot} up to ${top}`;
    svg('rect', { x: -25, y: 4, width: 50, height: 13, rx: 6.5, fill: 'var(--pole-shade)' }, g);
    svg('rect', { x: -9, y: -len, width: 18, height: len + 8, fill: 'var(--pole)' }, g);
    svg('rect', { x: 3, y: -len, width: 6, height: len + 8, fill: 'var(--pole-shade)' }, g);
    svg('circle', { cx: 0, cy: -len, r: 17, fill: 'var(--pole)' }, g);
  }

  function drawSharadi(head, tail, i) {
    const line = bodyLine(head, tail);
    const left = [];
    const right = [];
    const mid = [];
    const steps = 90;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const p = line(t);
      const ahead = line(Math.min(1, t + .004));
      const behind = line(Math.max(0, t - .004));
      const len = Math.hypot(ahead.x - behind.x, ahead.y - behind.y) || 1;
      const nx = -(ahead.y - behind.y) / len;
      const ny = (ahead.x - behind.x) / len;
      const half = 20 * (1 - t ** 2.2) + 2.5;
      left.push(`${(p.x + nx * half).toFixed(1)} ${(p.y + ny * half).toFixed(1)}`);
      right.push(`${(p.x - nx * half).toFixed(1)} ${(p.y - ny * half).toFixed(1)}`);
      mid.push(`${p.x.toFixed(1)} ${p.y.toFixed(1)}`);
    }
    const shape = `M${left.join('L')}L${right.reverse().join('L')}Z`;
    const clip = svg('clipPath', { id: `body${i}` }, $('defs'));
    svg('path', { d: shape }, clip);

    const body = svg('g', {}, $('bodies'));
    svg('path', { d: shape, fill: 'var(--sweater)', stroke: 'var(--sweater)', 'stroke-width': 3, 'stroke-linejoin': 'round' }, body);
    svg('path', { d: `M${mid.join('L')}`, fill: 'none', stroke: 'var(--sweater-band)', 'stroke-width': 60, 'stroke-dasharray': '9 25', 'clip-path': `url(#body${i})` }, body);

    const c = faceCentre(head);
    const holder = svg('g', { transform: `translate(${c.x} ${c.y})` }, $('heads'));
    svg('title', {}, holder).textContent = `Sharadi on ${head}, tail on ${tail}`;
    const face = svg('image', { href: FACE.src, x: -FACE.w / 2, y: -FACE.h / 2, width: FACE.w, height: FACE.h, class: 'face' }, holder);
    face.style.animationDelay = `${-i * 1.3}s`;
    return { line, holder, face };
  }

  drawCells();
  for (const [foot, top] of Object.entries(POLES)) drawPole(+foot, top);
  const sharadis = {};
  Object.entries(SHARADIS).forEach(([head, tail], i) => { sharadis[head] = drawSharadi(+head, tail, i); });
  $('board-desc').textContent = 'A board of 100 squares. '
    + Object.entries(POLES).map(([a, b]) => `Pole from ${a} up to ${b}.`).join(' ') + ' '
    + Object.entries(SHARADIS).map(([a, b]) => `Sharadi from ${a} down to ${b}.`).join(' ');

  /* ---------- Die ---------- */

  const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  // Where each side sits on the cube. Turning the cube the opposite way brings it to the front.
  const SIDES = { 1: [0, 0], 2: [0, 90], 3: [90, 0], 4: [-90, 0], 5: [0, -90], 6: [0, 180] };
  const cube = $('cube');
  const spin = { x: -14, y: 18 };

  for (const [n, [rx, ry]] of Object.entries(SIDES)) {
    const side = document.createElement('span');
    side.className = 'side';
    side.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg) translateZ(var(--half))`;
    for (const at of PIPS[n]) {
      const pip = document.createElement('span');
      pip.className = 'pip';
      pip.style.gridArea = `${Math.ceil(at / 3)} / ${((at - 1) % 3) + 1}`;
      side.append(pip);
    }
    cube.append(side);
  }
  const turnCube = () => { cube.style.transform = `rotateX(${spin.x}deg) rotateY(${spin.y}deg)`; };
  turnCube();

  function showDie(n) {
    const [rx, ry] = SIDES[n];
    // Keep turning the same way: at least one full turn past the current angle.
    const next = (from, to) => { const base = from + 360; return base + (((to - base) % 360) + 360) % 360; };
    spin.x = next(spin.x, -rx);
    spin.y = next(spin.y, -ry);
    turnCube();
  }

  /* ---------- Sound ---------- */

  let audio = null;
  let soundOn = true;
  try { soundOn = localStorage.getItem('sharadi-sound') !== 'off'; } catch { /* storage unavailable */ }

  function tone(from, to, length, { type = 'sine', gain = .12, delay = 0 } = {}) {
    if (!soundOn) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audio = audio || new Ctx();
    if (audio.state === 'suspended') audio.resume();
    const t = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const vol = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + length);
    vol.gain.setValueAtTime(gain, t);
    vol.gain.exponentialRampToValueAtTime(.0001, t + length);
    osc.connect(vol).connect(audio.destination);
    osc.start(t);
    osc.stop(t + length);
  }
  const sounds = {
    roll: () => [0, .09, .2, .34].forEach((d) => tone(190, 120, .06, { type: 'triangle', gain: .2, delay: d })),
    hop: () => tone(420, 560, .07),
    bite: () => tone(240, 70, .22, { type: 'sawtooth', gain: .07 }),
    slide: (s) => tone(620, 130, s, { gain: .1 }),
    climb: () => [330, 392, 494, 587, 659].forEach((f, i) => tone(f, f, .16, { delay: i * .16 })),
    win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, .32, { type: 'triangle', delay: i * .13 })),
  };

  /* ---------- Game ---------- */

  const root = document.querySelector('.game');
  const die = $('die');
  let game = null; // { players, count, turn, busy, over }

  // "You" needs different grammar from "Player 2".
  const say = (p, you, other) => (p.you ? you : `${p.name} ${other}`);
  const turnText = (p) => (p.you ? 'Your turn' : `${p.name}’s turn`);

  function status(main, sub = '') {
    $('status-main').textContent = main;
    $('status-sub').textContent = sub;
  }

  function place(p, x, y, s = 1) {
    p.x = x;
    p.y = y;
    p.el.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${s.toFixed(3)})`);
  }

  // Where a token rests, making room when several share a square.
  function restSpot(p) {
    const c = centre(p.at);
    const here = game.players.filter((o) => o.at === p.at);
    if (here.length === 1) return c;
    const i = here.indexOf(p);
    if (here.length === 2) return { x: c.x + (i ? 21 : -21), y: c.y };
    return { x: c.x + (i % 2 ? 21 : -21), y: c.y + (i < 2 ? -21 : 21) };
  }

  function settle() {
    const moves = game.players.map((p) => ({ p, x: p.x, y: p.y, to: restSpot(p) }));
    return tween(140, (t) => moves.forEach(({ p, x, y, to }) => place(p, x + (to.x - x) * t, y + (to.y - y) * t)));
  }

  function renderPlayers() {
    game.players.forEach((p, i) => {
      const current = i === game.turn;
      p.squareEl.textContent = p.at;
      if (current) p.row.setAttribute('aria-current', 'true');
      else p.row.removeAttribute('aria-current');
      p.el.classList.toggle('active', current && !game.over);
    });
    const me = game.players[game.turn];
    $('tokens').append(me.el); // current player on top
    die.setAttribute('aria-disabled', String(game.busy || game.over || !!me.bot));
  }

  function start(count) {
    const solo = count === 1;
    $('again').hidden = true;
    $('tokens').replaceChildren();
    $('burst').replaceChildren();
    $('players').replaceChildren();
    const players = Array.from({ length: solo ? 2 : count }, (_, i) => {
      const p = {
        name: solo ? ['You', 'Computer'][i] : `Player ${i + 1}`,
        you: solo && i === 0,
        bot: solo && i === 1,
        at: 1,
        rolls: 0,
        ...centre(1),
      };
      p.el = svg('g', { class: 'token' }, $('tokens'));
      svg('circle', { r: 27, fill: COLOURS[i] }, p.el);
      svg('text', { y: 10 }, p.el).textContent = i + 1;

      p.row = document.createElement('li');
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.style.background = COLOURS[i];
      chip.textContent = i + 1;
      const name = document.createElement('span');
      name.textContent = p.name;
      p.squareEl = document.createElement('span');
      p.squareEl.className = 'square';
      p.row.append(chip, name, p.squareEl);
      $('players').append(p.row);
      return p;
    });
    game = { players, count, turn: 0, busy: false, over: false };
    show('play');
    settle();
    status(turnText(players[0]), matchMedia('(pointer: coarse)').matches ? 'Tap the die to roll.' : 'Click the die or press space to roll.');
    renderPlayers();
    die.focus({ preventScroll: true });
  }

  function show(view) {
    root.dataset.view = view;
    $('resume').hidden = !game || game.over;
  }

  async function hopTo(p, square) {
    const from = { x: p.x, y: p.y };
    const to = centre(square);
    sounds.hop();
    await tween(185, (t) => {
      const lift = Math.sin(Math.PI * t);
      place(p, from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t - lift * 26, 1 + lift * .15);
    });
    p.at = square;
    p.squareEl.textContent = square;
  }

  async function slideDown(p, head) {
    const { line, holder, face } = sharadis[head];
    const tail = SHARADIS[head];
    $('heads').append(holder); // bring this face in front of the others
    face.classList.add('bite');
    sounds.bite();
    const from = { x: p.x, y: p.y };
    const mouth = { x: faceCentre(head).x - 4, y: faceCentre(head).y + 34 };
    await tween(420, (t) => place(p, from.x + (mouth.x - from.x) * t, from.y + (mouth.y - from.y) * t, 1 - .72 * t));
    const ms = 500 + (centre(tail).y - centre(head).y) * 1.7;
    sounds.slide(ms / 1000);
    await tween(ms, (t) => {
      const q = line(.06 + .94 * easeInOut(t));
      place(p, q.x, q.y, .28 + .72 * Math.min(1, t * 2.5));
    });
    face.classList.remove('bite');
    p.at = tail;
  }

  async function climb(p, foot) {
    const top = POLES[foot];
    const a = centre(foot);
    const b = centre(top);
    sounds.climb();
    await tween(500 + (a.y - b.y) * 1.3, (t) => {
      // Four pulls up the pole, with a little side-to-side.
      const k = t >= 1 ? 1 : (Math.floor(t * 4) + easeInOut((t * 4) % 1)) / 4;
      place(p, a.x + (b.x - a.x) * k + Math.sin(t * Math.PI * 4) * 7, a.y + (b.y - a.y) * k);
    });
    p.at = top;
  }

  function celebrate(colour) {
    if (reduced.matches) return;
    const c = centre(LAST);
    const dots = Array.from({ length: 44 }, (_, i) => {
      const angle = Math.random() * Math.PI * 2;
      const speed = 160 + Math.random() * 420;
      const el = svg('circle', { r: 7 + Math.random() * 9, fill: i % 3 ? colour : 'var(--pole)' }, $('burst'));
      return { el, dx: Math.cos(angle) * speed, dy: Math.sin(angle) * speed };
    });
    tween(1500, (t) => {
      const out = 1 - (1 - t) ** 3;
      for (const d of dots) {
        d.el.setAttribute('transform', `translate(${c.x + d.dx * out} ${c.y + d.dy * out + 420 * t * t})`);
        d.el.setAttribute('opacity', 1 - t ** 3);
      }
    }).then(() => dots.forEach((d) => d.el.remove()));
  }

  async function roll() {
    const g = game;
    if (!g || g.busy || g.over) return;
    const p = g.players[g.turn];
    const stale = () => g !== game; // a new game may start while this one is animating
    g.busy = true;
    renderPlayers();

    const n = 1 + Math.floor(Math.random() * 6);
    p.rolls++;
    status(say(p, 'You’re rolling', 'is rolling'));
    sounds.roll();
    showDie(n);
    await wait(reduced.matches ? 250 : 800);
    if (stale()) return;
    status(say(p, `You rolled ${n}`, `rolled ${n}`));

    let recap = say(p, `You rolled ${n}.`, `rolled ${n}.`);
    if (p.at + n > LAST) {
      status(say(p, `You rolled ${n}`, `rolled ${n}`), 'Too high. Land on 100 exactly.');
      recap = say(p, `You rolled ${n}, too high to move.`, `rolled ${n}, too high to move.`);
      await wait(900);
      if (stale()) return;
    } else {
      for (let i = 0; i < n; i++) {
        await hopTo(p, p.at + 1);
        if (stale()) return;
      }
      if (SHARADIS[p.at]) {
        const tail = SHARADIS[p.at];
        status(p.you ? 'Sharadi got you!' : `Sharadi got ${p.name}!`, `Down to ${tail}.`);
        recap = say(p, `You slid down to ${tail}.`, `slid down to ${tail}.`);
        await slideDown(p, p.at);
      } else if (POLES[p.at]) {
        const top = POLES[p.at];
        status(say(p, 'Up the pole!', 'climbs!'), `Up to ${top}.`);
        recap = say(p, `You climbed to ${top}.`, `climbed to ${top}.`);
        await climb(p, p.at);
      }
      if (stale()) return;
      await settle();
      if (stale()) return;
    }

    g.busy = false;
    if (p.at === LAST) {
      g.over = true;
      renderPlayers();
      show(root.dataset.view);
      $('again').hidden = false;
      status(say(p, 'You win!', 'wins!'), `Reached 100 in ${p.rolls} rolls.`);
      sounds.win();
      celebrate(COLOURS[g.players.indexOf(p)]);
      return;
    }
    if (n !== 6) g.turn = (g.turn + 1) % g.players.length;
    const next = g.players[g.turn];
    status(n === 6 ? say(next, 'Roll again', 'rolls again') : turnText(next), recap);
    renderPlayers();
    if (next.bot) {
      await wait(1000);
      // Hold the computer's turn while the new-game panel is open.
      if (!stale() && root.dataset.view === 'play') roll();
    }
  }

  /* ---------- Controls ---------- */

  const humanRoll = () => { if (game && !game.players[game.turn].bot) roll(); };
  die.addEventListener('click', humanRoll);
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.repeat || root.dataset.view !== 'play') return;
    if (e.target.closest('button, input')) return; // the focused control handles it
    e.preventDefault();
    humanRoll();
  });
  $('setup').addEventListener('submit', (e) => {
    e.preventDefault();
    start(+new FormData(e.target).get('players'));
  });
  $('new-game').addEventListener('click', () => {
    show('setup');
    document.querySelector('.primary').focus({ preventScroll: true });
  });
  $('again').addEventListener('click', () => start(game.count));
  $('resume').addEventListener('click', () => {
    show('play');
    die.focus({ preventScroll: true });
    if (game.players[game.turn].bot) roll();
  });
  const paintSound = () => { $('sound').textContent = soundOn ? 'Sound on' : 'Sound off'; };
  $('sound').addEventListener('click', () => {
    soundOn = !soundOn;
    try { localStorage.setItem('sharadi-sound', soundOn ? 'on' : 'off'); } catch { /* storage unavailable */ }
    paintSound();
  });
  paintSound();
})();
