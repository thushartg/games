(() => {
  'use strict';

  const { $, svg, html, show, status, tween, wait, ease, mix, tone, tune, count, COLOURS } = Kit;
  const LIFT = 22; // faces sit a little above the middle of their square
  const NAMES = ['Red', 'Green', 'Purple', 'Orange'];

  const sounds = {
    roll: () => [0, .09, .2, .34].forEach((delay) => tone(190, 120, .06, { type: 'triangle', gain: .2, delay })),
    hop: () => tone(420, 560, .07),
    say: () => tone(330, 392, .1),
    call: () => tune([392, 392], .1, .12, { type: 'triangle' }),
    truth: () => tune([523, 659], .1, .18, { type: 'triangle' }),
    lie: () => tune([233, 175], .13, .24, { type: 'triangle', gain: .16 }),
    climb: () => tune([330, 392, 494, 587], .1, .14),
    slide: () => tone(620, 130, .6, { gain: .1 }),
    bite: () => tone(240, 70, .22, { type: 'sawtooth', gain: .07 }),
    win: () => tune([523, 659, 784, 1047], .13, .32, { type: 'triangle' }),
  };

  const centre = Kit.numbered($('cells'), Rules.SIDE, Rules.colRow);
  for (const [foot, top] of Object.entries(Rules.POLES)) Kit.pole($('poles'), centre(Number(foot)), centre(top), 1.5);
  const lineOf = (head, tail) => Kit.hang({ x: centre(head).x, y: centre(head).y - LIFT }, centre(tail), 34);
  const sharadis = Object.fromEntries(Object.entries(Rules.SHARADIS).map(([head, tail]) => {
    const one = Kit.sharadi($('bodies'), $('heads'), { height: 168, half: 28 });
    one.draw(lineOf(Number(head), tail));
    return [head, one];
  }));
  Kit.die($('die'));

  let players = []; // { name, you, computer, token, lies, caught, seen }
  let squares = [];
  let turn = 0;
  let game = 0; // goes up with each new game, so an old one knows to stop
  let playing = false;

  const pause = (ms) => wait(Kit.reduced.matches ? Math.min(ms, 700) : ms);

  /* ---------- What everyone sees ---------- */

  function showDie(n) {
    Kit.die($('die'), n);
    $('die').setAttribute('aria-label', n ? `The die shows ${n}` : 'A hidden die');
  }

  function drawPlayers(final = false) {
    $('players').replaceChildren(...players.map((p, i) => {
      const li = html('li');
      if (i === turn && !final) li.setAttribute('aria-current', 'true');
      const chip = html('span', { class: 'chip', text: i + 1 }, li);
      chip.style.background = COLOURS[i];
      html('span', { text: p.name }, li);
      html('span', { class: 'square', text: final ? `${count(p.lies, 'lie')}, ${p.caught} caught` : squares[i] }, li);
      return li;
    }));
  }

  function settle(ms = 150) {
    return Promise.all(players.map((p, i) => {
      const here = squares.flatMap((n, j) => (n === squares[i] ? [j] : []));
      const off = Kit.spread(here.length, here.indexOf(i), 38);
      const c = centre(squares[i]);
      return glide(p.token, { x: c.x + off.x, y: c.y + off.y }, ms);
    }));
  }

  function glide(piece, to, ms) {
    const from = { x: piece.x, y: piece.y };
    return tween(ms, (t) => piece.at(mix(from.x, to.x, ease(t)), mix(from.y, to.y, ease(t))));
  }

  function lead(at, n) {
    const { end, by } = Rules.go(at, n);
    if (end === Rules.LAST) return 'wins';
    return by === 'pole' ? `up to ${end}` : by === 'sharadi' ? `down to ${end}` : `to ${end}`;
  }

  // Shows some buttons and waits for one of them to be pressed.
  function ask(options) {
    return new Promise((resolve) => {
      $('answers').replaceChildren(...options.map(({ text, value, quiet }) => {
        const button = html('button', { type: 'button', class: quiet ? 'second' : 'primary', text });
        button.addEventListener('click', () => { $('answers').replaceChildren(); resolve(value); });
        return button;
      }));
      if (Kit.usingTab()) $('answers').firstChild.focus();
    });
  }

  function askClaim(at, roll) {
    return new Promise((resolve) => {
      $('claims').replaceChildren(...[1, 2, 3, 4, 5, 6].map((n) => {
        const button = html('button', { type: 'button', class: n === roll ? 'rolled' : '', 'aria-label': `Say ${n}, ${lead(at, n)}${n === roll ? ', the truth' : ''}` });
        html('b', { text: n }, button);
        button.append(lead(at, n));
        button.addEventListener('click', () => { $('claims').hidden = true; resolve(n); });
        return button;
      }));
      $('claims').hidden = false;
      if (Kit.usingTab()) $('claims').children[roll - 1].focus();
    });
  }

  /* ---------- Movement ---------- */

  async function walk(i, move) {
    const { token } = players[i];
    for (let n = squares[i] + 1; n <= move.land; n++) {
      sounds.hop();
      const from = { x: token.x, y: token.y };
      const to = centre(n);
      await tween(170, (t) => token.at(mix(from.x, to.x, t), mix(from.y, to.y, t) - Math.sin(Math.PI * t) * 42));
    }
    if (move.by === 'pole') {
      sounds.climb();
      await glide(token, centre(move.end), 620);
    } else if (move.by === 'sharadi') {
      sharadis[move.land].bite();
      sounds.bite();
      await pause(360);
      sounds.slide();
      const line = lineOf(move.land, move.end);
      await tween(700, (t) => { const p = line(ease(t)); token.at(p.x, p.y); });
    }
  }

  // Sharadi comes up from under the board, takes hold and pulls.
  async function drag(i, to) {
    const { token } = players[i];
    const from = { x: token.x, y: token.y };
    const end = centre(to);
    const one = Kit.sharadi($('grab-body'), $('grab-head'), { height: 168, half: 28 });
    const reach = (x, y) => one.draw(Kit.hang({ x, y: y + 66 }, { x, y: 1240 }, 24));
    await tween(460, (t) => reach(from.x, mix(1100, from.y, ease(t))));
    one.bite();
    sounds.bite();
    await pause(360);
    sounds.slide();
    await tween(640, (t) => {
      const x = mix(from.x, end.x, ease(t));
      const y = mix(from.y, end.y, ease(t));
      token.at(x, y);
      reach(x, y);
    });
    await tween(380, (t) => reach(end.x, mix(end.y, 1100, t * t)));
    one.remove();
  }

  /* ---------- One turn ---------- */

  const rate = (a, b) => a / (a + b);

  async function secretRoll() {
    showDie();
    sounds.roll();
    $('die').classList.add('rolling');
    await pause(620);
    $('die').classList.remove('rolling');
    return 1 + Math.floor(Math.random() * 6);
  }

  async function claimBy(p, at, stale) {
    if (p.computer) {
      status('The computer rolls', 'You can’t see what it got.');
      const roll = await secretRoll();
      await pause(700);
      const callRate = Math.max(...players.filter((q) => q !== p).map((q) => q.seen.calls / q.seen.chances));
      return { roll, claim: Rules.chooseClaim({ at, roll, callRate }) };
    }
    showDie();
    if (p.you) status('Your turn', 'Nobody will see what you roll.');
    else status(`${p.name}’s turn`, 'Take the phone. Nobody else should look.');
    await ask([{ text: 'Roll in secret' }]);
    status('Rolling');
    const roll = await secretRoll();
    if (stale()) return {}; // a new game started while the die was rolling
    showDie(roll);
    status(`You rolled ${roll}`, 'What will you say?');
    const claim = await askClaim(at, roll);
    showDie();
    return { roll, claim };
  }

  // Works out who calls the bluff, if anyone. Returns a player's number or null.
  async function callers(p, at, claim) {
    const others = players.map((_, i) => i).filter((i) => i !== turn);
    const { land, end, by } = Rules.go(at, claim);
    const where = end === Rules.LAST ? 'That would win the game.'
      : by === 'pole' ? `That’s ${land}, then up the pole to ${end}.`
        : by === 'sharadi' ? `That’s ${land}, then down to ${end}.` : `That would be square ${end}.`;
    if (p.you) {
      status(`You said ${claim}`, 'The computer is thinking it over.');
      await pause(900 + Math.random() * 700);
      const me = players[others[0]];
      const lieRate = rate(p.seen.lies, p.seen.truths);
      me.seen.chances += 1;
      return Rules.decideCall({ at, claim, me: squares[others[0]], lieRate }) ? others[0] : null;
    }
    const says = `${p.computer ? 'The computer' : p.name} says ${claim}`;
    if (others.length === 1) {
      const [other] = others;
      status(says, p.computer ? where : `${where} ${players[other].name}, do you believe it?`);
      const call = await ask([{ text: 'Call the bluff', value: true }, { text: 'Believe it', value: false, quiet: true }]);
      players[other].seen.chances += 1;
      return call ? other : null;
    }
    status(says, `${where} Who’s calling the bluff?`);
    return ask([...others.map((i) => ({ text: players[i].name, value: i })), { text: 'Nobody', value: null, quiet: true }]);
  }

  // Plays one turn. Returns the winner's number once there is one.
  async function takeTurn(stale) {
    const p = players[turn];
    const at = squares[turn];
    drawPlayers();
    players.forEach((q, i) => q.token.el.classList.toggle('active', i === turn));
    $('tokens').append(p.token.el);

    const { roll, claim } = await claimBy(p, at, stale);
    if (stale()) return null;
    sounds.say();
    const caller = await callers(p, at, claim);
    if (stale()) return null;

    const out = Rules.settle(squares, turn, { roll, claim, caller });
    if (out.lied) p.lies += 1;
    const who = p.you ? 'You' : p.computer ? 'The computer' : p.name;

    if (caller === null) {
      status(p.you ? 'The computer believes you' : `${who} ${p.computer ? 'gets away with it' : `moves ${claim}`}`, p.you && out.lied ? 'Good lie.' : '');
      await pause(700);
    } else {
      const c = players[caller];
      const accuser = c.you ? 'You' : c.computer ? 'The computer' : c.name;
      c.seen.calls += 1;
      p.seen[out.lied ? 'lies' : 'truths'] += 1;
      if (out.lied) p.caught += 1;
      sounds.call();
      status(`${accuser} ${c.you ? 'call' : 'calls'} the bluff`);
      $('die').classList.add('rolling');
      await pause(800);
      if (stale()) return null;
      $('die').classList.remove('rolling');
      showDie(roll);
      sounds[out.lied ? 'lie' : 'truth']();
      const loser = players[out.loser];
      const loserName = loser.you ? 'you' : loser.computer ? 'the computer' : loser.name;
      status(out.lied ? 'It was a lie' : 'It was the truth', `${who} rolled ${roll}. Down ${loserName} ${loser.you ? 'go' : 'goes'}.`);
      await pause(900);
      if (stale()) return null;
      await drag(out.loser, out.squares[out.loser]);
      if (stale()) return null;
    }

    if (out.move) await walk(turn, out.move);
    if (stale()) return null;
    squares = out.squares;
    drawPlayers();
    await settle();
    await pause(450);
    return out.winner;
  }

  /* ---------- Start and finish ---------- */

  async function play(people) {
    const mine = ++game;
    const stale = () => mine !== game;
    const alone = people === 1;
    $('tokens').replaceChildren();
    $('grab-body').replaceChildren();
    $('grab-head').replaceChildren();
    $('burst').replaceChildren();
    $('answers').replaceChildren();
    $('claims').hidden = true;
    $('die').classList.remove('rolling');
    players = Array.from({ length: alone ? 2 : people }, (_, i) => ({
      name: alone ? ['You', 'Computer'][i] : NAMES[i],
      you: alone && i === 0,
      computer: alone && i === 1,
      token: Kit.token($('tokens'), i + 1, COLOURS[i], 40),
      lies: 0,
      caught: 0,
      seen: { lies: 2, truths: 2, calls: 2, chances: 5 }, // a cautious first guess, until there's evidence
    }));
    squares = players.map(() => 1);
    turn = 0;
    playing = true;
    settle(0);
    show('play');

    for (;;) {
      const winner = await takeTurn(stale);
      if (stale()) return;
      if (winner !== null) { finish(winner, people); return; }
      turn = (turn + 1) % players.length;
    }
  }

  function finish(winner, people) {
    playing = false;
    const p = players[winner];
    drawPlayers(true);
    showDie();
    sounds.win();
    Kit.celebrate($('burst'), { ...centre(Rules.LAST), colours: [COLOURS[winner], COLOURS[winner], 'var(--pole)'], reach: 700 });
    const lies = p.lies ? `${count(p.lies, 'lie')}, ${p.caught ? `${p.caught} caught` : 'none caught'}.` : 'Without a single lie.';
    status(p.you ? 'You win!' : p.computer ? 'The computer wins' : `${p.name} wins!`, lies);
    ask([{ text: 'Play again' }]).then(() => play(people));
  }

  /* ---------- Controls ---------- */

  $('setup').addEventListener('submit', (e) => {
    e.preventDefault();
    play(Number(new FormData(e.target).get('players')));
  });
  $('new-game').addEventListener('click', () => {
    $('resume').hidden = !playing;
    show('setup');
  });
  $('resume').addEventListener('click', () => show('play'));
  Kit.soundButton($('sound'));
})();
