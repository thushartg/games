(() => {
  'use strict';

  const { $, svg, html, show, status, tween, ease, mix, tone, tune, list, count, COLOURS } = Kit;
  const CELL = 100;
  const LIFT = 14; // the face sits a little above the middle of its square

  const sounds = {
    plan: () => tone(300, 360, .06, { gain: .06 }),
    hop: () => tone(420, 560, .07, { gain: .07 }),
    climb: () => tune([330, 392, 494, 587], .1, .14, { gain: .09 }),
    crash: () => tone(180, 60, .3, { type: 'triangle', gain: .2 }),
    bite: () => tone(240, 70, .22, { type: 'sawtooth', gain: .07 }),
    slide: (s) => tone(620, 130, s, { gain: .1 }),
    quit: () => tune([330, 262, 196], .11, .2, { type: 'triangle' }),
    win: () => tune([523, 659, 784, 1047], .13, .32, { type: 'triangle' }),
    lose: () => tune([392, 330, 262, 196], .16, .3, { type: 'triangle' }),
  };

  const centre = Kit.numbered($('cells'), 10, Rules.colRow);
  const sharadi = Kit.sharadi($('bodies'), $('heads'));

  let state = null;
  let action = { type: 'stretch' }; // what Sharadi will do once everyone rolls
  let choosing = 'stretch'; // which kind of action the buttons are set to
  let busy = false;
  let game = 0; // goes up with each new game, so anything still moving knows to stop
  let tokens = [];
  let ghosts = [];
  let poles = {};

  /* ---------- Sharadi on the board ---------- */

  let pose = null; // where the head is drawn, and how many rows of tail hang below it
  let posing = 0;
  const lineOf = ({ x, y, rows }) => Kit.hang({ x, y: y - LIFT }, { x, y: y + Math.max(.42, rows) * CELL });
  const poseFor = ({ head, tail }) => ({ ...centre(head), rows: Math.min(tail, Rules.colRow(head).row) });

  function strike(to, ms = 240) {
    const id = ++posing;
    const from = pose || to;
    return tween(ms, (t) => {
      if (id !== posing) return;
      const e = ease(t);
      pose = { x: mix(from.x, to.x, e), y: mix(from.y, to.y, e), rows: mix(from.rows, to.rows, e) };
      sharadi.draw(lineOf(pose));
    });
  }

  /* ---------- Runners on the board ---------- */

  // Spreads out runners who share a square. `squares` has null for anyone not on the board.
  function standing(squares) {
    return squares.map((n, i) => {
      if (n === null) return null;
      const here = squares.flatMap((m, j) => (m === n ? [j] : []));
      const off = Kit.spread(here.length, here.indexOf(i), 25);
      const c = centre(n);
      return { x: c.x + off.x, y: c.y + off.y };
    });
  }
  const placed = () => standing(state.runners.map((r) => (Rules.running(r) ? r.at : null)));

  /* ---------- Planning ---------- */

  const poleAt = (point) => Object.keys(state.poles).map(Number).reduce((best, foot) => {
    const a = centre(foot);
    const b = centre(state.poles[foot]);
    const y = Math.min(a.y, Math.max(b.y, point.y));
    const away = Math.hypot(point.x - a.x, point.y - y);
    return away < best.away ? { foot, away } : best;
  }, { foot: null, away: 70 }).foot;

  function describe(sights) {
    const next = Rules.plan(state, action);
    const caught = sights.flatMap((s, i) => (s && s.fall ? [i + 1] : []));
    const danger = sights.flatMap((s, i) => (s && s.end === Rules.LAST ? [i + 1] : []));
    const after = danger.length ? ` ${list(danger)} will reach 100!` : caught.length ? ` You’ll catch ${list(caught)}.` : '';
    if (action.type === 'move') return [`Move to ${action.to}`, `Your tail shrinks to ${count(next.tail, 'row')}.${after}`];
    if (action.type === 'knock') return [`Knock down the pole at ${action.foot}`, `Nobody can climb it again.${after}`];
    if (choosing === 'move') return ['Where to?', Rules.reach(state.tail) ? 'Tap a square inside the dashed box.' : 'Your tail is too short to move. Stretch first.'];
    if (choosing === 'knock') return ['Which pole?', Object.keys(state.poles).length ? 'Tap the one you want gone.' : 'There aren’t any left.'];
    return ['Stay and stretch', `${next.tail === state.tail ? 'Your tail is as long as it gets.' : `Your tail grows to ${count(next.tail, 'row')}.`}${after}`];
  }

  function drawRunners(sights) {
    $('players').replaceChildren(...state.runners.map((r, i) => {
      const s = sights[i];
      const li = html('li');
      const chip = html('span', { class: 'chip', text: i + 1 }, li);
      chip.style.background = COLOURS[i];
      if (!s) {
        li.classList.add('out');
        html('span', { text: 'gave up' }, li);
        return li;
      }
      Kit.die(svg('svg', { class: 'die', role: 'img', 'aria-label': `rolls ${r.roll}` }, li), r.roll);
      let text = `to ${s.end}`;
      if (s.stuck) text = 'can’t move';
      else if (s.fall) text = `falls ${count(s.fall, 'row')}`;
      else if (s.end === Rules.LAST) text = 'reaches 100';
      else if (s.top) text = `climbs to ${s.end}`;
      html('span', { class: s.fall || s.end === Rules.LAST ? 'caught' : '', text }, li);
      const nerve = html('span', { class: 'nerve', role: 'img', 'aria-label': `${r.nerve} of ${Rules.NERVE} nerve left` }, li);
      for (let n = 0; n < Rules.NERVE; n++) html('i', { class: n < r.nerve ? 'on' : '' }, nerve);
      return li;
    }));
  }

  function drawTail(next) {
    $('tail-label').textContent = 'Tail';
    $('tail').replaceChildren(...Array.from({ length: Rules.MAX_TAIL }, (_, n) => {
      const li = html('li');
      const kind = n < Math.min(state.tail, next.tail) ? 'on' : n < next.tail ? 'more' : n < state.tail ? 'less' : '';
      html('i', { class: kind }, li);
      return li;
    }));
  }

  // Shows what will happen if everyone rolls now.
  function preview(quiet = false) {
    const next = Rules.plan(state, action);
    const sights = state.runners.map((r) => (Rules.running(r) ? Rules.foresee(r, next) : null));
    strike(poseFor(next));

    $('marks').replaceChildren();
    const reach = Rules.reach(state.tail);
    if (reach && choosing !== 'knock') {
      const { col, row } = Rules.colRow(state.head);
      const [left, right] = [Math.max(0, col - reach), Math.min(9, col + reach)];
      const [low, high] = [Math.max(0, row - reach), Math.min(9, row + reach)];
      svg('rect', {
        x: left * CELL + 4, y: 1000 - (high + 1) * CELL + 4, width: (right - left + 1) * CELL - 8, height: (high - low + 1) * CELL - 8, rx: 14, class: 'reach',
      }, $('marks'));
    }

    const spots = standing(sights.map((s) => (s && !s.stuck ? s.end : null)));
    ghosts.forEach((ghost, i) => {
      ghost.el.toggleAttribute('hidden', !spots[i]);
      if (spots[i]) glide(ghost, spots[i]);
    });

    $('poles').classList.toggle('choosing', choosing === 'knock');
    for (const [foot, el] of Object.entries(poles)) el.classList.toggle('going', action.type === 'knock' && action.foot === Number(foot));
    for (const button of $('choices').children) button.setAttribute('aria-pressed', button.dataset.do === choosing);
    drawRunners(sights);
    drawTail(next);
    if (!quiet) status(...describe(sights));
    // "Move" and "Knock down" need a target first.
    $('roll').disabled = choosing !== action.type;
  }

  function glide(piece, to, ms = 200) {
    const from = { x: piece.x, y: piece.y };
    return tween(ms, (t) => piece.at(mix(from.x, to.x, ease(t)), mix(from.y, to.y, ease(t))));
  }

  function choose(kind) {
    if (busy) return;
    choosing = kind;
    if (action.type !== kind) action = { type: 'stretch' };
    preview();
  }

  function planMove(to) {
    if (to === state.head) { choose('stretch'); return; }
    if (!Rules.plan(state, { type: 'move', to })) {
      if (Rules.distance(state.head, to) > Rules.reach(state.tail)) status('That’s too far', 'Stretch first to reach further.');
      else status('You can’t go there', to === Rules.LAST ? '100 is out of bounds.' : 'Someone’s standing on it.');
      return;
    }
    choosing = 'move';
    action = { type: 'move', to };
    sounds.plan();
    preview();
  }

  function planKnock(foot) {
    if (!foot) return;
    action = { type: 'knock', foot };
    sounds.plan();
    preview();
  }

  /* ---------- A round ---------- */

  async function hop(piece, to) {
    const from = { x: piece.x, y: piece.y };
    await tween(135, (t) => piece.at(mix(from.x, to.x, t), mix(from.y, to.y, t) - Math.sin(Math.PI * t) * 26));
  }

  async function fell(el) {
    const [, x, y, turn] = el.getAttribute('transform').match(/translate\((.+) (.+)\) rotate\((.+)\)/).map(Number);
    sounds.crash();
    await tween(420, (t) => {
      el.setAttribute('transform', `translate(${x} ${y}) rotate(${turn + 88 * t * t})`);
      el.setAttribute('opacity', 1 - Math.max(0, t - .7) / .3);
    });
    el.remove();
  }

  async function roll() {
    if (busy || !state || state.result || $('roll').disabled) return;
    const mine = game;
    const stale = () => mine !== game;
    const { moves, state: after } = Rules.play(state, action);
    busy = true;
    $('roll').disabled = true;
    $('marks').replaceChildren();
    ghosts.forEach((ghost) => ghost.el.setAttribute('hidden', ''));
    $('poles').classList.remove('choosing');
    status('Here they come');
    if (Kit.reduced.matches) await Kit.wait(350); // the rest is instant, and a double tap shouldn't play two rounds
    if (stale()) return;

    if (action.type === 'knock') {
      await fell(poles[action.foot]);
      if (stale()) return;
      delete poles[action.foot];
    }

    // Everyone hops at once, one square at a time.
    const most = Math.max(...moves.map((m) => (m ? m.land - m.from : 0)));
    for (let step = 1; step <= most; step++) {
      sounds.hop();
      await Promise.all(moves.map((m, i) => (m && m.from + step <= m.land ? hop(tokens[i], centre(m.from + step)) : null)));
      if (stale()) return;
    }

    const climbers = moves.flatMap((m, i) => (m && m.top ? [i] : []));
    if (climbers.length) {
      sounds.climb();
      await Promise.all(climbers.map((i) => glide(tokens[i], centre(moves[i].top), 520)));
      if (stale()) return;
    }

    const caught = moves.flatMap((m, i) => (m && m.bitten ? [i] : []));
    if (caught.length) {
      sharadi.bite();
      sounds.bite();
      await Kit.wait(Kit.reduced.matches ? 0 : 380);
      if (stale()) return;
      const line = lineOf(pose);
      const ms = 240 + 110 * Math.max(...caught.map((i) => moves[i].fall));
      sounds.slide(ms / 1000);
      await Promise.all(caught.map((i) => tween(ms, (t) => {
        const p = line(ease(t));
        tokens[i].at(p.x, p.y);
      })));
      if (stale()) return;
    }

    const quitters = after.runners.flatMap((r, i) => (moves[i] && !Rules.running(r) ? [i] : []));
    if (quitters.length) {
      sounds.quit();
      await Promise.all(quitters.map((i) => tween(420, (t) => {
        const { x, y } = tokens[i];
        tokens[i].at(x, y, 1 - t);
      })));
      if (stale()) return;
      quitters.forEach((i) => tokens[i].el.remove());
    }

    state = after;
    const spots = placed();
    await Promise.all(tokens.map((token, i) => (spots[i] ? glide(token, spots[i], 120) : null)));
    if (stale()) return;
    busy = false;
    if (state.result) { finish(); return; }

    action = { type: 'stretch' };
    choosing = 'stretch';
    preview(true);
    const names = (who) => list(who.map((i) => i + 1));
    const fallen = caught.filter((i) => moves[i].fall);
    if (quitters.length) status(`${names(quitters)} gave up!`, 'Keep going.');
    else if (fallen.length) status(`Got ${names(fallen)}!`, 'What next?');
    else status(state.round === 2 ? 'Nobody caught' : 'Missed', 'What next?');
  }

  /* ---------- Start and finish ---------- */

  function finish() {
    const rounds = state.round - 1;
    const key = `sharadi-best-${state.runners.length}`;
    $('marks').replaceChildren();
    drawRunners(state.runners.map(() => null));
    if (state.result === 'won') {
      const best = Kit.load(key, null);
      if (best === null || rounds < best) Kit.save(key, rounds);
      sounds.win();
      Kit.celebrate($('burst'), { ...centre(state.head), colours: [...COLOURS, 'var(--pole)'] });
      status('They all gave up!', `It took ${count(rounds, 'round')}. ${best === null ? '' : rounds < best ? 'That’s your best yet.' : `Your best is ${best}.`}`);
    } else {
      sounds.lose();
      const winner = state.runners.findIndex((r) => r.at === Rules.LAST) + 1;
      status(`${winner} got to 100`, `You held them off for ${count(rounds, 'round')}.`);
      drawFinal(winner);
    }
    controls(false);
  }

  function drawFinal(winner) {
    [...$('players').children].forEach((li, i) => {
      if (!Rules.running(state.runners[i])) return;
      li.classList.toggle('out', i + 1 !== winner);
      li.lastChild.textContent = i + 1 === winner ? 'reached 100' : `got to ${state.runners[i].at}`;
    });
  }

  function controls(playing) {
    for (const id of ['roll', 'choices']) $(id).hidden = !playing;
    document.querySelector('.tail').hidden = !playing;
    $('again').hidden = playing;
  }

  function start(runners) {
    game += 1;
    busy = false;
    state = Rules.create(runners);
    action = { type: 'stretch' };
    choosing = 'stretch';
    for (const id of ['tokens', 'ghosts', 'poles', 'burst']) $(id).replaceChildren();
    poles = Object.fromEntries(Object.entries(state.poles).map(([foot, top]) => [foot, Kit.pole($('poles'), centre(Number(foot)), centre(top))]));
    tokens = state.runners.map((_, i) => Kit.token($('tokens'), i + 1, COLOURS[i], 27));
    ghosts = state.runners.map((_, i) => {
      const ghost = Kit.token($('ghosts'), i + 1, 'none', 24);
      ghost.el.setAttribute('class', 'token ghost');
      ghost.el.style.color = COLOURS[i];
      return ghost;
    });
    placed().forEach((p, i) => { tokens[i].at(p.x, p.y); ghosts[i].at(p.x, p.y); });
    controls(true);
    show('play');
    preview(true);
    status('Your move', 'The dashed counters show where everyone lands next.');
  }

  /* ---------- Controls ---------- */

  $('setup').addEventListener('submit', (e) => {
    e.preventDefault();
    start(Number(new FormData(e.target).get('runners')));
  });
  $('new-game').addEventListener('click', () => {
    $('resume').hidden = !state || Boolean(state.result);
    show('setup');
  });
  $('resume').addEventListener('click', () => show('play'));
  $('again').addEventListener('click', () => start(state.runners.length));
  $('roll').addEventListener('click', roll);
  $('choices').addEventListener('click', (e) => {
    const button = e.target.closest('button');
    if (button) choose(button.dataset.do);
  });
  Kit.soundButton($('sound'));

  const planning = () => state && !state.result && !busy && Kit.view() === 'play';

  $('board').addEventListener('click', (e) => {
    if (!planning()) return;
    const point = Kit.pointIn($('board'), e);
    if (choosing === 'knock') { planKnock(poleAt(point)); return; }
    const col = Math.floor(point.x / CELL);
    const row = 9 - Math.floor(point.y / CELL);
    if (col >= 0 && col < 10 && row >= 0 && row < 10) planMove(Rules.square(col, row));
  });

  document.addEventListener('keydown', (e) => {
    if (!planning()) return;
    const dir = Kit.direction(e);
    if (dir) {
      e.preventDefault();
      if (choosing === 'knock') {
        const feet = Object.keys(state.poles).map(Number);
        const at = feet.indexOf(action.foot);
        const step = dir === 'left' || dir === 'down' ? -1 : 1;
        planKnock(feet[(at + step + feet.length) % feet.length] ?? feet[0]);
        return;
      }
      const { col, row } = Rules.colRow(action.type === 'move' ? action.to : state.head);
      const [x, y] = { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0] }[dir];
      if (col + x >= 0 && col + x < 10 && row + y >= 0 && row + y < 10) planMove(Rules.square(col + x, row + y));
    } else if (e.key === 'Enter' && !e.target.closest('button, a')) {
      e.preventDefault();
      roll();
    }
  });

  // Something to look at behind the setup panel.
  for (const [foot, top] of Object.entries(Rules.POLES)) Kit.pole($('poles'), centre(Number(foot)), centre(top));
  strike(poseFor({ head: 45, tail: 4 }), 0);
})();
