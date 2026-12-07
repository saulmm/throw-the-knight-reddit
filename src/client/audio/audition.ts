/**
 * Sound audition page (src/client/sfx.html): every sound as a button, sliders for its opts,
 * and three scripted scenes with game-like timing. Dev only; open /sfx.html on the local server.
 */
import { createSfx, isLoop, type LoopName, type SfxLoop, type SfxName, type SfxOpts } from './sfx';
import { createMusic, type Mood } from './music';
import { THEMES } from './themes';

type Param = 'pitch' | 'size' | 'combo' | 'speed' | 'power';
interface Entry {
  name: SfxName;
  what: string;
  params?: Param[];
  /** A small extra button that plays a run of this sound. */
  extra?: [string, (o: SfxOpts) => void];
}

const sfx = createSfx();
const music = createMusic(sfx);
/** The zone music names, in journey order, for the audition. */
const THEME_LABEL: Record<string, string> = {
  camp: 'Camp: cheerful march',
  fields: 'Fields: pastoral',
  village: 'Village: bouncy',
  wood: 'Old Wood: mysterious',
  fen: 'Fen: bubbly swing',
  moor: 'Moor: windy minor',
  coast: 'Storm Coast: driving',
  dunes: 'Dune Sea: exotic',
  grove: 'Mushroom Grove: dreamy waltz',
  ridge: 'Frost Ridge: sparkly bells',
  ember: 'Ember Foothills: stomping volcano groove',
  crystal: 'Crystal Canyon: glassy echo arpeggios',
  reef: 'Sunken Reef: swaying bubbles under the sea',
  forge: 'Clockwork Forge: ticking machine groove',
  banquet: "Giant's Banquet: a pompous little minuet",
  temple: 'Vine Temple: marimba jungle runs',
  edge: 'Edge: airy, in awe',
  beyond: 'Beyond: the march, changed',
};
const timers: number[] = [];
const running = new Set<SfxLoop>();
/** Resets for loop buttons, so Stop and Sound off put them back to the play state. */
const resets: (() => void)[] = [];

function at(ms: number, fn: () => void): void {
  timers.push(window.setTimeout(fn, ms));
}
function stopAll(): void {
  for (const t of timers.splice(0)) clearTimeout(t);
  for (const l of running) l.stop();
  running.clear();
  for (const r of resets) r();
}
function startLoop(name: LoopName, o: SfxOpts): SfxLoop {
  const l = sfx.loop(name, o);
  running.add(l);
  return l;
}
/** Change a loop's opts linearly from a to b over ms, in 50 ms steps. */
function ramp(l: SfxLoop, key: 'speed' | 'power', from: number, to: number, start: number, ms: number): void {
  for (let t = 0; t <= ms; t += 50) at(start + t, () => l.set({ [key]: from + ((to - from) * t) / ms }));
}

const GROUPS: [string, Entry[]][] = [
  ['Aim', [
    { name: 'crankTick', what: 'Ratchet tick; pitch follows the angle', params: ['pitch'],
      extra: ['sweep', () => { for (let i = 0; i < 14; i++) at(i * 70, () => sfx.play('crankTick', { pitch: -6 + i })); }] },
    { name: 'angleLock', what: 'Click and a short ratchet rattle' },
    { name: 'hammerRise', what: 'Loop: rising tone that follows power', params: ['power'] },
    { name: 'hammerHit', what: 'Woody thwack' },
  ]],
  ['Launch', [
    { name: 'launch', what: 'Whoosh with a pitch drop' },
    { name: 'verdictPerfect', what: 'PERFECT jingle' },
    { name: 'verdictGreat', what: 'GREAT jingle' },
    { name: 'verdictGood', what: 'GOOD jingle' },
    { name: 'verdictLow', what: 'LOW: deflated' },
  ]],
  ['Flight', [
    { name: 'flap', what: 'Chirp' },
    { name: 'diveStart', what: 'Loop: falling whistle; follows speed', params: ['speed'] },
    { name: 'diveEnd', what: 'Pull out of the dive' },
    { name: 'chargeGain', what: 'Flap charge gained' },
    { name: 'hundred', what: 'Each 100 m' },
    { name: 'zoneEnter', what: 'New zone; pitch per zone', params: ['pitch'] },
    { name: 'rideSting', what: 'Creature ride starts (shared)', params: [] },
    { name: 'fireworkPop', what: 'Firework bomb (Siege Camp)', params: [] },
    { name: 'hayFlump', what: 'Hay bale bomb (Mill Fields)', params: [] },
    { name: 'bellDing', what: 'Bell bomb, both rings (Village)', params: [] },
    { name: 'bellDong', what: 'Bell tower ring (Village)', params: [] },
    { name: 'ballistaTwang', what: 'Ballista fires (Siege Camp)', params: [] },
    { name: 'windmillWhoosh', what: 'Windmill fling (Mill Fields)', params: [] },
    { name: 'jellyBoing', what: "Plum pudding and its jelly bounces (Giant's Banquet)", params: ['pitch'] },
    { name: 'spoonFlip', what: "Giant spoon flip (Giant's Banquet)", params: [] },
    { name: 'coconutBonk', what: 'Coconut bomb (Vine Temple)', params: [] },
    { name: 'idolGust', what: 'Golden idol gust (Vine Temple)', params: [] },
    { name: 'rideLead', what: 'Ride lead note; pitch per creature', params: ['pitch'] },
    { name: 'armGlint', what: 'A BOOST arms him (gold trail starts), after the flap',
      extra: ['with flap', () => { sfx.play('flap'); sfx.play('armGlint'); }] },
    { name: 'fullPower', what: 'FULL POWER!: an armed set piece kicks at full',
      extra: ['plain vs armed', () => { sfx.play('ventBlow'); at(1400, () => { sfx.play('flap'); sfx.play('armGlint'); }); at(1900, () => { sfx.play('ventBlow'); sfx.play('fullPower'); }); }] },
    { name: 'kickHint', what: '"BOOST first: next hit full power!" hint (first throws)' },
    { name: 'boostFull', what: 'Gem taken with charges full ("BOOSTS FULL")',
      extra: ['gem +1 vs full', () => { const gem = (): void => { sfx.play('star', { combo: 9 }); at(70, () => sfx.play('star', { combo: 12 })); }; gem(); at(420, () => sfx.play('chargeGain')); at(1200, gem); at(1360, () => sfx.play('boostFull')); }] },
    { name: 'tapCall', what: 'Ending: TAP! with the pulsing BOOST button (not muffled)',
      extra: ['over heartbeat', () => { sfx.setMuffle(0.8); sfx.play('heartbeat'); at(300, () => sfx.play('tapCall')); at(700, () => sfx.play('heartbeat')); at(1500, () => sfx.setMuffle(0)); }] },
  ]],
  ['Bombs', [
    { name: 'slam', what: 'Dive slam, before the boom' },
    { name: 'boom', what: 'Explosion; size and combo tag', params: ['size', 'combo'],
      extra: ['chain of 6', (o) => { for (let i = 0; i < 6; i++) at(i * 420, () => sfx.play('boom', { ...o, combo: i + 1 })); }] },
    { name: 'rocketRide', what: 'Loop: buzzing engine; follows speed', params: ['speed'] },
    { name: 'comboBreak', what: 'A combo breaks: sad slide whistle' },
    { name: 'rocketGrab', what: 'Knight clamps onto a rocket' },
    { name: 'rocketCough', what: 'Rocket sputters before it bursts' },
    { name: 'rocketBurst', what: 'Rocket ends' },
    { name: 'spring', what: 'Boing' },
    { name: 'golden', what: 'Jackpot sparkle and coins' },
  ]],
  ['Combo', [
    { name: 'star', what: 'Star chime; combo climbs the scale', params: ['combo'],
      extra: ['run of 8', () => { for (let i = 0; i < 8; i++) at(i * 90, () => sfx.play('star', { combo: i })); }] },
    { name: 'glideStar', what: 'Glide trail star ping; combo climbs the major scale', params: ['combo'],
      extra: ['run of 8', () => { for (let i = 0; i < 8; i++) at(i * 700, () => sfx.play('glideStar', { combo: i })); }] },
    { name: 'starLine', what: 'Full star line' },
    { name: 'comboWord', what: 'Combo milestone accent', params: ['combo'] },
    { name: 'feverStart', what: 'Fever begins' },
    { name: 'feverLoop', what: 'Loop: fever bed; speed opens it', params: ['speed'] },
    { name: 'feverEnd', what: 'Fever ends' },
  ]],
  ['Ground', [
    { name: 'bounce', what: 'Soft thud; speed scales it', params: ['speed'] },
    { name: 'skip', what: 'Light skip tap', params: ['speed'] },
    { name: 'slideLoop', what: 'Loop: scrape; follows speed', params: ['speed'] },
    { name: 'gapTick', what: 'Held breath; speed = closeness', params: ['speed'],
      extra: ['close in', () => { let t = 0; for (let i = 0; i < 14; i++) { const k = i / 13; at(t, () => sfx.play('gapTick', { speed: k })); t += 420 - 300 * k; } }] },
    { name: 'almost', what: 'So close!' },
    { name: 'stop', what: 'Stop and settle' },
    { name: 'flagKnock', what: 'Wooden knock on a flag' },
  ]],
  ['Results', [
    { name: 'newBest', what: 'New best fanfare' },
    { name: 'resultIn', what: 'Result card whoosh' },
    { name: 'countTick', what: 'Digits counting', params: ['pitch'],
      extra: ['count', () => { for (let i = 0; i < 24; i++) at(i * 45, () => sfx.play('countTick', { pitch: i / 4 })); }] },
    { name: 'missionDone', what: 'Mission done ding' },
    { name: 'crown', what: 'Crown flourish' },
    { name: 'lastThrow', what: 'Last throw warning' },
    { name: 'rivalLead', what: 'End card: "You lead!"',
      extra: ['after card', () => { sfx.play('ticketIn'); at(280, () => sfx.play('rivalLead')); }] },
  ]],
  ['UI', [{ name: 'uiTap', what: 'Soft click' }, { name: 'boostEmpty', what: 'Empty BOOST tap: dull thunk' }]],
  ['Fun', [
    { name: 'boing', what: 'Comic boing on a bounce; speed raises the pitch', params: ['speed'],
      extra: ['bounces', () => { [1, 0.7, 0.45, 0.25].forEach((v, i) => at(i * 380, () => sfx.play('boing', { speed: v, gain: 0.55 + 0.45 * v }))); }] },
    { name: 'oof', what: 'Knight voice: "oof" on a hard landing', params: ['pitch'] },
    { name: 'wheee', what: 'Knight voice: "wheee" on a big launch', params: ['pitch'] },
    { name: 'hup', what: 'Knight voice: "hup" on a boost', params: ['pitch'] },
    { name: 'fuse', what: 'Fuse sizzle as he nears a bomb' },
    { name: 'chirp', what: 'Bird chirp as a flock scatters', params: ['pitch'],
      extra: ['flock', () => { sfx.play('chirp'); at(90, () => sfx.play('chirp', { pitch: 3, gain: 0.6 })); at(210, () => sfx.play('chirp', { pitch: -2, gain: 0.5 })); }] },
    { name: 'ooh', what: 'Crowd "ooh" on a near miss' },
    { name: 'whoosh', what: 'Whoosh past a bomb; speed makes it faster', params: ['speed'] },
    { name: 'mumble', what: "Commander's speech bubble at the aim: low mumble" },
    { name: 'aww', what: 'Crowd "aww" (the game plays it at half level when a x5 to x9 combo breaks)' },
  ]],
];

const RANGE: Record<Param, [number, number, number, number]> = {
  pitch: [-12, 12, 1, 0],
  size: [0, 2, 0.1, 1],
  combo: [0, 15, 1, 1],
  speed: [0, 1, 0.05, 0.6],
  power: [0, 1, 0.05, 0.5],
};

// ---------------------------------------------------------------- scenes

function crank(n: number, start: number): void {
  for (let i = 0; i < n; i++) at(start + i * 70, () => sfx.play('crankTick', { pitch: -6 + i }));
}
function hammer(start: number, ms: number, top: number): void {
  at(start, () => {
    const l = startLoop('hammerRise', { power: 0 });
    ramp(l, 'power', 0, top, 0, ms);
    at(ms + 50, () => { l.stop(); running.delete(l); });
  });
  at(start + ms + 50, () => sfx.play('hammerHit'));
  at(start + ms + 100, () => sfx.play('launch'));
}
function slide(start: number, ms: number, from: number): void {
  at(start, () => {
    const l = startLoop('slideLoop', { speed: from });
    ramp(l, 'speed', from, 0.05, 0, ms);
    at(ms, () => { l.stop(); running.delete(l); });
  });
}

const SCENES: [string, () => void][] = [
  ['A good throw', () => {
    crank(12, 0);
    at(900, () => sfx.play('angleLock'));
    hammer(1150, 1100, 0.95);
    at(2550, () => sfx.play('verdictPerfect'));
    at(3300, () => sfx.play('boom', { size: 0, combo: 1, pan: -0.2 }));
    at(3450, () => sfx.play('chargeGain'));
    for (let i = 0; i < 4; i++) at(3800 + i * 100, () => sfx.play('star', { combo: i }));
    at(4500, () => sfx.play('boom', { size: 1, combo: 2 }));
    at(4900, () => sfx.play('flap'));
    at(5400, () => sfx.play('boom', { size: 2, combo: 3, pan: 0.2 }));
    at(5500, () => sfx.play('comboWord', { combo: 3 }));
    at(5900, () => sfx.play('feverStart'));
    at(6600, () => startLoop('feverLoop', { speed: 0.8 }));
    for (let i = 4; i < 9; i++) at(6700 + (i - 4) * 90, () => sfx.play('star', { combo: i }));
    at(7200, () => sfx.play('starLine'));
    at(8200, () => sfx.play('feverEnd'));
    at(8250, () => { for (const l of running) l.stop(); running.clear(); });
    at(8500, () => sfx.play('bounce', { speed: 0.9 }));
    at(8950, () => sfx.play('skip', { speed: 0.6 }));
    at(9250, () => sfx.play('bounce', { speed: 0.4 }));
    slide(9400, 3400, 0.9);
    let t = 10000;
    for (let i = 0; i < 12; i++) { const k = i / 11; at(t, () => sfx.play('gapTick', { speed: k })); t += 380 - 260 * k; }
    at(12900, () => sfx.play('almost'));
    at(13400, () => sfx.play('stop'));
  }],
  ['A short throw', () => {
    crank(5, 0);
    at(400, () => sfx.play('angleLock'));
    hammer(650, 450, 0.3);
    at(1300, () => sfx.play('verdictLow'));
    at(2700, () => sfx.play('bounce', { speed: 0.5 }));
    slide(2900, 1100, 0.4);
    at(4000, () => sfx.play('stop'));
  }],
  ['A new best', () => {
    at(0, () => sfx.play('stop'));
    at(500, () => sfx.play('flagKnock'));
    at(800, () => sfx.play('newBest'));
    at(2300, () => sfx.play('resultIn'));
    for (let i = 0; i < 24; i++) at(2700 + i * 45, () => sfx.play('countTick', { pitch: i / 4 }));
    at(3900, () => sfx.play('missionDone'));
  }],
];

// ---------------------------------------------------------------- page

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

/** Turn sound on from a tap if it is off, so any button works as the first gesture. */
function ensureOn(): void {
  if (!sfx.isEnabled()) setPower(true);
  sfx.unlock();
}

let powerBtn: HTMLButtonElement;
function setPower(on: boolean): void {
  sfx.setEnabled(on);
  if (on) sfx.unlock();
  else stopAll();
  powerBtn.classList.toggle('on', on);
  powerBtn.textContent = on ? 'Sound on' : 'Sound off';
}

function card(e: Entry): HTMLElement {
  const c = el('div', 'card');
  const opts: SfxOpts = {};
  const loop = isLoop(e.name);
  const b = el('button', loop ? 'loop' : '', loop ? `▶ ${e.name}` : e.name);
  c.append(b, el('div', 'what', e.what));
  let handle: SfxLoop | null = null;
  const reset = (): void => {
    handle = null;
    b.classList.remove('on');
    b.textContent = `▶ ${e.name}`;
  };
  if (loop) resets.push(reset);
  for (const p of e.params ?? []) {
    const [min, max, stepV, def] = RANGE[p];
    opts[p] = def;
    const l = el('label', 'slider');
    const input = el('input');
    Object.assign(input, { type: 'range', min: String(min), max: String(max), step: String(stepV), value: String(def) });
    const out = el('output', '', String(def));
    input.addEventListener('input', () => {
      opts[p] = Number(input.value);
      out.textContent = input.value;
      handle?.set(opts);
    });
    l.append(el('span', '', p), input, out);
    c.append(l);
  }
  b.addEventListener('click', () => {
    ensureOn();
    if (!loop) return sfx.play(e.name, opts);
    if (handle) {
      handle.stop();
      running.delete(handle);
      return reset();
    }
    handle = startLoop(e.name as LoopName, opts);
    b.classList.add('on');
    b.textContent = `■ ${e.name}`;
  });
  if (e.extra) {
    const [label, fn] = e.extra;
    const x = el('button', 'extra', label);
    x.addEventListener('click', () => {
      ensureOn();
      fn(opts);
    });
    c.append(x);
  }
  return c;
}

/** The music panel: a button per zone theme, the mood, the bright layer, a duck, and a zone run with cross-fades. */
function musicPanel(): HTMLElement {
  const p = el('section', 'panel');
  p.append(el('h2', '', 'Music'), el('p', 'hint', 'One theme per zone, low under the effects. A new theme starts on the next bar line with a cross-fade.'));
  const g = el('div', 'grid');
  const buttons: HTMLButtonElement[] = [];
  let playing: string | null = null;
  const show = (): void => {
    for (const b of buttons) b.classList.toggle('on', b.dataset['id'] === playing);
  };
  const play = (id: string | null): void => {
    playing = id;
    music.play(id);
    show();
  };
  for (const t of THEMES) {
    const c = el('div', 'card');
    const b = el('button', 'loop', `▶ ${t.id}`);
    b.dataset['id'] = t.id;
    b.addEventListener('click', () => {
      ensureOn();
      play(playing === t.id ? null : t.id);
    });
    buttons.push(b);
    c.append(b, el('div', 'what', THEME_LABEL[t.id] ?? t.id));
    g.append(c);
  }
  p.append(g);
  const row = el('div', 'scenes');
  const moods: [Mood, string][] = [['aim', 'Mood: aim (soft)'], ['flight', 'Mood: flight (full)'], ['rest', 'Mood: rest (soft)']];
  for (const [m, label] of moods) {
    const b = el('button', '', label);
    b.addEventListener('click', () => music.mood(m));
    row.append(b);
  }
  const bright = el('button', '', 'Bright layer: off');
  let on = false;
  bright.addEventListener('click', () => {
    ensureOn();
    on = !on;
    music.bright(on);
    bright.textContent = `Bright layer: ${on ? 'on' : 'off'}`;
  });
  const duck = el('button', '', 'Big blast (duck)');
  duck.addEventListener('click', () => {
    ensureOn();
    sfx.play('boom', { size: 2, combo: 3 });
    music.duck(0.55, 450);
  });
  const run = el('button', '', 'Zone run (8 s each)');
  run.addEventListener('click', () => {
    ensureOn();
    music.mood('flight');
    const ids = THEMES.map((t) => t.id);
    ids.forEach((id, i) => at(i * 8000, () => play(id)));
  });
  const stop = el('button', 'stop', 'Stop music');
  stop.addEventListener('click', () => play(null));
  row.append(bright, duck, run, stop);
  p.append(row);
  return p;
}

function build(root: HTMLElement): void {
  root.append(el('h1', '', 'Throw the Knight: sound'), el('p', 'sub', 'Every sound is made in code. Tap to hear it.'));

  const top = el('section', 'panel top');
  powerBtn = el('button', '', 'Sound off');
  powerBtn.id = 'power';
  powerBtn.addEventListener('click', () => setPower(!sfx.isEnabled()));
  const vol = el('label', 'vol');
  const v = el('input');
  Object.assign(v, { type: 'range', min: '0', max: '1', step: '0.05', value: '0.8' });
  v.addEventListener('input', () => sfx.setVolume(Number(v.value)));
  vol.append(el('span', '', 'Volume'), v);
  top.append(powerBtn, vol);
  root.append(top);
  setPower(sfx.isEnabled());

  const scenes = el('section', 'panel');
  scenes.append(el('h2', '', 'Scenes'));
  const sg = el('div', 'scenes');
  for (const [name, run] of SCENES) {
    const b = el('button', '', name);
    b.addEventListener('click', () => {
      stopAll();
      ensureOn();
      run();
    });
    sg.append(b);
  }
  const stop = el('button', 'stop', 'Stop');
  stop.addEventListener('click', stopAll);
  sg.append(stop);
  scenes.append(sg, el('p', 'hint', 'Phones: turn the ringer switch on (iPhone) or the page stays silent.'));
  root.append(scenes);
  root.append(musicPanel());

  for (const [title, entries] of GROUPS) {
    const p = el('section', 'panel');
    const g = el('div', 'grid');
    for (const e of entries) g.append(card(e));
    p.append(el('h2', '', title), g);
    root.append(p);
  }

  document.addEventListener('visibilitychange', () => (document.hidden ? sfx.suspend() : sfx.resume()));
}

const app = document.getElementById('app');
if (app) build(app);
