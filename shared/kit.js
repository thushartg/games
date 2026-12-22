/* Helpers shared by the games. Load this before a game's own scripts. */
const Kit = (() => {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const touch = matchMedia('(pointer: coarse)');

  /* ---------- Page ---------- */

  const $ = (id) => document.getElementById(id);

  function build(el, { text, ...attrs }, parent) {
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
    if (text !== undefined) el.textContent = text;
    if (parent) parent.append(el);
    return el;
  }
  const svg = (tag, attrs = {}, parent = null) => build(document.createElementNS(NS, tag), attrs, parent);
  const html = (tag, attrs = {}, parent = null) => build(document.createElement(tag), attrs, parent);

  // When the buttons last changed. The Controls section uses it.
  let changed = -Infinity;

  // Each page has a setup panel and a play panel.
  const show = (view) => { document.querySelector('.game').dataset.view = view; changed = performance.now(); };
  const view = () => document.querySelector('.game').dataset.view;

  function status(main, sub = '') {
    $('status-main').textContent = main;
    $('status-sub').textContent = sub;
  }

  /* ---------- Motion ---------- */

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // Calls draw(0..1) over ms. Finishes at once if there's no time to fill, the tab is hidden or motion is reduced.
  function tween(ms, draw) {
    return new Promise((resolve) => {
      if (ms <= 0 || document.hidden || reduced.matches) { draw(1); resolve(); return; }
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

  const ease = (t) => (t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
  const mix = (a, b, t) => a + (b - a) * t;

  // A burst of dots from one spot, for a win.
  function celebrate(layer, { x, y, colours, reach = 580 }) {
    if (reduced.matches) return;
    const dots = Array.from({ length: 44 }, (_, i) => {
      const angle = Math.random() * Math.PI * 2;
      const speed = reach * (.28 + Math.random() * .72);
      const el = svg('circle', { r: 7 + Math.random() * 9, fill: colours[i % colours.length] }, layer);
      return { el, dx: Math.cos(angle) * speed, dy: Math.sin(angle) * speed };
    });
    tween(1500, (t) => {
      const out = 1 - (1 - t) ** 3;
      for (const dot of dots) {
        dot.el.setAttribute('transform', `translate(${x + dot.dx * out} ${y + dot.dy * out + 420 * t * t})`);
        dot.el.setAttribute('opacity', 1 - t ** 3);
      }
    }).then(() => dots.forEach((dot) => dot.el.remove()));
  }

  /* ---------- Saved between visits ---------- */

  function load(key, fallback) {
    try {
      const saved = localStorage.getItem(`games-${key}`);
      return saved === null ? fallback : JSON.parse(saved);
    } catch { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(`games-${key}`, JSON.stringify(value)); } catch { /* storage unavailable */ }
  }

  /* ---------- Sound ---------- */

  // Sharadi and Pole uses this same setting, so turning sound off there turns it off everywhere.
  const SOUND_KEY = 'sharadi-sound';
  let audio = null;
  let soundOn = true;
  try { soundOn = localStorage.getItem(SOUND_KEY) !== 'off'; } catch { /* storage unavailable */ }

  // One note that glides from one pitch to another and fades out.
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
  const tune = (notes, gap, length, options = {}) => notes.forEach((f, i) => tone(f, f, length, { ...options, delay: i * gap }));

  // Turns a button into a speaker that switches the sound on and off.
  function soundButton(button) {
    button.classList.add('icon-button');
    const paint = () => {
      const icon = svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' });
      svg('path', { d: 'M3.5 9.5v5H7l4.5 4v-13L7 9.5Z', class: 'icon-solid' }, icon);
      svg('path', { d: soundOn ? 'M15 9a4.2 4.2 0 0 1 0 6M17.8 6.2a8.2 8.2 0 0 1 0 11.6' : 'M15.5 9.5l5 5M20.5 9.5l-5 5' }, icon);
      button.replaceChildren(icon);
      button.title = soundOn ? 'Turn sound off' : 'Turn sound on';
      button.setAttribute('aria-label', button.title);
    };
    button.addEventListener('click', () => {
      soundOn = !soundOn;
      try { localStorage.setItem(SOUND_KEY, soundOn ? 'on' : 'off'); } catch { /* storage unavailable */ }
      paint();
    });
    paint();
  }

  /* ---------- Controls ---------- */

  // When buttons appear, vanish or move, a finger may already be on its way to what was there before.
  // So presses are ignored for a moment after any change, and so is one that was under way at the time.
  const SETTLE = 350;
  const settling = () => performance.now() - changed < SETTLE;
  const panel = document.querySelector('.play');
  if (panel) {
    new MutationObserver((records) => {
      const moved = records.some(({ type, target, oldValue, addedNodes, removedNodes }) => (type === 'attributes'
        ? target.hidden === (oldValue === null)
        : [...addedNodes, ...removedNodes].some((node) => node.tagName === 'BUTTON')));
      if (moved) changed = performance.now();
    }).observe(panel, { subtree: true, childList: true, attributeFilter: ['hidden'], attributeOldValue: true });
  }

  // True for someone getting around with the Tab key, in which case new buttons should take the focus.
  let tabbing = false;
  const usingTab = () => tabbing;

  let pressed = -Infinity; // when the latest press began
  addEventListener('pointerdown', () => { tabbing = false; pressed = performance.now(); }, true);
  addEventListener('keydown', (e) => {
    if (e.key === 'Tab') tabbing = true;
    if (e.key === 'Enter' && (e.repeat || settling())) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  addEventListener('click', (e) => {
    if (!e.detail) return; // it came from the keyboard
    // Clicking leaves the focus on the button, and then the space bar would press it again instead of playing the game.
    e.target.closest('button, [role="button"]')?.blur();
    // A press from over a second ago was a drag or a swipe, and has nothing to do with this click.
    const recent = performance.now() - pressed < 1000;
    if (recent && changed > pressed - SETTLE) { e.preventDefault(); e.stopImmediatePropagation(); }
    pressed = -Infinity;
  }, true);

  const KEYS = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
  };
  // 'up', 'down', 'left' or 'right' for an arrow or WASD key press, otherwise undefined.
  const direction = (e) => (e.metaKey || e.ctrlKey || e.altKey ? undefined : KEYS[e.code]);

  // Calls handler(direction) when a finger or mouse drags across el, and tap(event) when it doesn't.
  // With repeat, one long drag can turn corners without lifting. Only works while the play panel is showing.
  function onSwipe(el, handler, { distance = 24, repeat = false, tap } = {}) {
    let from = null;
    let swiped = false;
    document.querySelector('.game').classList.add('swipes');
    el.addEventListener('pointerdown', (e) => { from = view() === 'play' ? { x: e.clientX, y: e.clientY } : null; swiped = false; });
    el.addEventListener('pointerup', (e) => { if (from && !swiped && tap) tap(e); });
    el.addEventListener('pointermove', (e) => {
      if (!from) return;
      const dx = e.clientX - from.x;
      const dy = e.clientY - from.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < distance) return;
      from = repeat ? { x: e.clientX, y: e.clientY } : null;
      swiped = true;
      if (Math.abs(dx) > Math.abs(dy)) handler(dx > 0 ? 'right' : 'left');
      else handler(dy > 0 ? 'down' : 'up');
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(type, () => { from = null; });
  }

  // Where a pointer event is, in the drawing's own units.
  function pointIn(drawing, e) {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(drawing.getScreenCTM().inverse());
    return { x: p.x, y: p.y };
  }

  /* ---------- Levels ---------- */

  // Fills #levels with numbered buttons and puts a dot on the ones already finished.
  // Calls open(i) when one is pressed. Levels count from 0.
  function levels(key, total, open) {
    const best = load(`${key}-best`, {});
    const buttons = Array.from({ length: total }, (_, i) => {
      const button = html('button', { type: 'button', text: i + 1 }, $('levels'));
      button.addEventListener('click', () => open(i));
      return button;
    });
    const paint = (current) => buttons.forEach((button, i) => {
      button.classList.toggle('done', i in best);
      button.setAttribute('aria-label', `${i + 1}${i in best ? ', finished' : ''}`);
      if (i === current) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    });
    const first = () => Math.max(0, buttons.findIndex((_, i) => !(i in best))); // the first one not finished yet
    paint(first());
    return {
      paint,
      first,
      finish(i, score) {
        if (i in best && best[i] <= score) return;
        best[i] = score;
        save(`${key}-best`, best);
      },
    };
  }

  /* ---------- Board pieces ---------- */

  const COLOURS = ['#d42c58', '#09825d', '#8347dc', '#cf520d'];

  // A numbered board whose rows wind upwards. Returns a function giving the middle of any square.
  function numbered(layer, side, colRow) {
    const size = 1000 / side;
    const last = side * side;
    const centre = (n) => {
      const { col, row } = colRow(n);
      return { x: (col + .5) * size, y: 1000 - (row + .5) * size };
    };
    for (let n = 1; n <= last; n++) {
      const { col, row } = colRow(n);
      const x = col * size;
      const y = 1000 - (row + 1) * size;
      const kind = n === last ? 'cell-last' : (col + row) % 2 ? 'tile-alt' : 'tile';
      svg('rect', { x, y, width: size + .5, height: size + .5, class: kind }, layer);
      if (n === last) svg('text', { x: x + size / 2, y: y + size / 2 + 14, class: 'cell-last-num', text: n }, layer);
      else svg('text', { x: x + size * .09, y: y + size * .09 + 17, class: 'cell-num', text: n }, layer);
    }
    return centre;
  }

  // A numbered counter. at(x, y) moves it.
  function token(layer, label, colour, r = 29) {
    const el = svg('g', { class: 'token' }, layer);
    svg('circle', { r, fill: colour }, el);
    svg('text', { y: r * .36, style: `font-size:${r}px`, text: label }, el);
    const piece = {
      el, x: 0, y: 0,
      at(x, y, scale = 1) {
        piece.x = x;
        piece.y = y;
        el.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${scale.toFixed(3)})`);
      },
    };
    return piece;
  }

  const HEADING = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

  // A round little person whose eyes look where they're going. at(x, y) moves them.
  function person(layer, colour, r) {
    const el = svg('g', { class: 'person' }, layer);
    svg('circle', { r, fill: colour, class: 'person-body' }, el);
    const eyes = svg('g', {}, el);
    const pupils = [-1, 1].map((side) => {
      const x = side * r * .34;
      svg('circle', { cx: x, r: r * .26, fill: '#fff' }, eyes);
      return svg('circle', { cx: x, r: r * .13, fill: '#1b1a33' }, eyes);
    });
    const one = {
      el, x: 0, y: 0,
      at(x, y, scale = 1) {
        one.x = x;
        one.y = y;
        el.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${scale.toFixed(3)})`);
      },
      look(dir) {
        const [x, y] = HEADING[dir] || [0, 0];
        eyes.setAttribute('transform', `translate(${x * r * .2} ${y * r * .24})`);
        for (const pupil of pupils) pupil.setAttribute('transform', `translate(${x * r * .1} ${y * r * .1})`);
      },
    };
    return one;
  }

  // Where to stand when several counters share a square.
  function spread(many, i, gap = 27) {
    if (many < 2) return { x: 0, y: 0 };
    const angle = Math.PI * 2 * i / many - (many === 2 ? 0 : Math.PI / 2);
    return { x: Math.cos(angle) * gap, y: Math.sin(angle) * gap };
  }

  const PIPS = {
    1: [[0, 0]],
    2: [[-1, -1], [1, 1]],
    3: [[-1, -1], [0, 0], [1, 1]],
    4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
    5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
    6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
  };
  // Draws one side of a die into an svg element. Leave n out for a die that's being kept secret.
  function die(el, n) {
    el.setAttribute('viewBox', '0 0 100 100');
    el.replaceChildren();
    svg('rect', { x: 1, y: 1, width: 98, height: 98, rx: 23, class: 'die-side' }, el);
    if (!n) svg('text', { x: 50, y: 71, class: 'die-secret', text: '?' }, el);
    else for (const [x, y] of PIPS[n]) svg('circle', { cx: 50 + x * 25, cy: 50 + y * 25, r: 10, class: 'die-pip' }, el);
    return el;
  }

  // "1", "1 and 2", "1, 2 and 3"
  const list = (items) => (items.length < 2 ? `${items[0] ?? ''}` : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);
  const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

  /* ---------- Sharadi ---------- */

  const FACE = { src: '../assets/sharadi.png', ratio: 539 / 720 };

  // The line a body follows when it hangs from a to b, waving a little in between.
  function hang(a, b, sway = 27) {
    const waves = Math.max(.5, Math.abs(b.y - a.y) / 210);
    return (t) => {
      const lean = t * t * (3 - 2 * t);
      const swing = Math.min(1, t * 3, (1 - t) * 4) * sway * Math.sin(2 * Math.PI * waves * t);
      return { x: mix(a.x, b.x, lean) + swing, y: mix(a.y, b.y, t) };
    };
  }

  // Outline and centre line of a body that tapers along line(t), from neck (t = 0) to tail tip (t = 1).
  function bodyShape(line, half) {
    const left = [];
    const right = [];
    const spine = [];
    const steps = 70;
    const at = (x, y) => `${x.toFixed(1)} ${y.toFixed(1)}`;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = line(t);
      const ahead = line(Math.min(1, t + .004));
      const behind = line(Math.max(0, t - .004));
      const len = Math.hypot(ahead.x - behind.x, ahead.y - behind.y) || 1;
      const nx = -(ahead.y - behind.y) / len;
      const ny = (ahead.x - behind.x) / len;
      const w = half * (1 - t ** 2.2) + half / 8;
      left.push(at(p.x + nx * w, p.y + ny * w));
      right.push(at(p.x - nx * w, p.y - ny * w));
      spine.push(at(p.x, p.y));
    }
    return { outline: `M${left.join('L')}L${right.reverse().join('L')}Z`, spine: `M${spine.join('L')}` };
  }

  // A Sharadi: a striped body with the photo, untouched, as its head.
  let made = 0;
  function sharadi(bodies, heads, { height = 115, half = 20 } = {}) {
    const id = `sharadi-${made++}`;
    const body = svg('g', {}, bodies);
    const clip = svg('path', {}, svg('clipPath', { id }, body));
    const skin = svg('path', { class: 'sharadi-skin' }, body);
    const bands = svg('path', { class: 'sharadi-bands', 'clip-path': `url(#${id})` }, body);
    const head = svg('g', {}, heads);
    const width = height * FACE.ratio;
    const face = svg('image', { href: FACE.src, x: -width / 2, y: -height / 2, width, height, class: 'face' }, head);
    face.style.animationDelay = `${-made * 1.3}s`;
    return {
      head,
      face,
      draw(line) {
        const { outline, spine } = bodyShape(line, half);
        clip.setAttribute('d', outline);
        skin.setAttribute('d', outline);
        bands.setAttribute('d', spine);
        const { x, y } = line(0);
        head.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
      },
      bite() {
        face.classList.add('bite');
        setTimeout(() => face.classList.remove('bite'), 620);
      },
      remove() { body.remove(); head.remove(); },
    };
  }

  // A pole from a to b, foot first.
  function pole(layer, a, b, scale = 1) {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const angle = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI + 90;
    // Drawn upright from (0,0) to (0,-len), then turned into place.
    const g = svg('g', { transform: `translate(${a.x} ${a.y}) rotate(${angle})` }, layer);
    const s = (n) => n * scale;
    svg('rect', { x: s(-25), y: s(4), width: s(50), height: s(13), rx: s(6.5), fill: 'var(--pole-shade)' }, g);
    svg('rect', { x: s(-9), y: -len, width: s(18), height: len + s(8), fill: 'var(--pole)' }, g);
    svg('rect', { x: s(3), y: -len, width: s(6), height: len + s(8), fill: 'var(--pole-shade)' }, g);
    svg('circle', { cx: 0, cy: -len, r: s(17), fill: 'var(--pole)' }, g);
    return g;
  }

  return {
    $, svg, html, show, view, status,
    wait, tween, ease, mix, celebrate, reduced, touch,
    load, save,
    tone, tune, soundButton,
    usingTab, direction, onSwipe, pointIn,
    levels,
    COLOURS, HEADING, numbered, token, person, spread, die, list, count,
    hang, sharadi, pole,
  };
})();
