import { boostWords, hopWords } from './tutorial';
import { twistChip, twistIcon, twistName, twistRule } from '../twistArt';
import { noKeyboardFocus } from './noFocus';
import type { TwistId } from '../../shared/sim/twist';
import type { FlierId } from '../../shared/sim/types';
import { TRAIT, type Trait } from '../../shared/sim/fliers';
import { group1 } from '../../shared/format';

const SHEET_PNGS = import.meta.glob(
  '../../../assets/sprites/gba/knight-*.png',
  { eager: true, query: '?url', import: 'default' }
) as Record<string, string>;
const SHEET_JSONS = import.meta.glob(
  '../../../assets/sprites/gba/knight-*.json',
  { eager: true, import: 'default' }
) as Record<string, unknown>;
/** Portrait crop of the seated knight frame: the helmet and the plume. */
const PORTRAIT = { w: 20, h: 16, dx: 2, dy: 0, scale: 3 };
/** How often (ms) the aim screen re-measures where a chip may sit under the Today card (Hud.aimToastTop). */
const AIM_TOP_MS = 200;

/** Draws a knight's head from its sprite sheet into a canvas, enlarged with nearest neighbour. */
function portrait(id: FlierId): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = PORTRAIT.w * PORTRAIT.scale;
  cv.height = PORTRAIT.h * PORTRAIT.scale;
  cv.className = 'portrait-art';
  const png = Object.entries(SHEET_PNGS).find(([p]) =>
    p.endsWith(`/knight-${id}.png`)
  )?.[1];
  const json = Object.entries(SHEET_JSONS).find(([p]) =>
    p.endsWith(`/knight-${id}.json`)
  )?.[1] as { frames: Record<string, { x: number; y: number }> } | undefined;
  const f = json?.frames['loaded-0'];
  if (png === undefined || f === undefined)
    throw new Error(`no knight sheet for ${id}`);
  const img = new Image();
  img.onload = () => {
    const ctx = cv.getContext('2d');
    if (ctx === null) return;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      img,
      f.x + PORTRAIT.dx,
      f.y + PORTRAIT.dy,
      PORTRAIT.w,
      PORTRAIT.h,
      0,
      0,
      cv.width,
      cv.height
    );
  };
  img.src = png;
  return cv;
}

const GEM_PNG = Object.entries(
  import.meta.glob('../../../assets/sprites/gba/gem.png', {
    eager: true,
    query: '?url',
    import: 'default',
  }) as Record<string, string>
)[0]?.[1];
const GEM_JSON = Object.values(
  import.meta.glob('../../../assets/sprites/gba/gem.json', {
    eager: true,
    import: 'default',
  })
)[0] as
  | { frames: Record<string, { x: number; y: number; w: number; h: number }> }
  | undefined;

/** The push gem from its sprite sheet, enlarged with nearest neighbour. */
export function gemIcon(scale = 3): HTMLCanvasElement {
  const f = GEM_JSON?.frames['idle-0'];
  if (GEM_PNG === undefined || f === undefined) throw new Error('no gem sheet');
  const cv = document.createElement('canvas');
  cv.width = f.w * scale;
  cv.height = f.h * scale;
  cv.className = 'gem-art';
  const img = new Image();
  img.onload = () => {
    const ctx = cv.getContext('2d');
    if (ctx === null) return;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, f.x, f.y, f.w, f.h, 0, 0, cv.width, cv.height);
  };
  img.src = GEM_PNG;
  return cv;
}

/** A small pixel icon drawn from rows of '#' cells, for the icon buttons. */
/** BOOST's arrow: up and forward, the way a boost sends the knight. */
const BOOST_ARROW = [
  '..#####',
  '....###',
  '...####',
  '..###.#',
  '.###..#',
  '###....',
  '.#.....',
];

export function pixelIcon(
  rows: readonly string[],
  colour: string,
  cell = 3
): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = (rows[0]?.length ?? 0) * cell;
  cv.height = rows.length * cell;
  cv.className = 'icon-art';
  const ctx = cv.getContext('2d');
  if (ctx !== null) {
    ctx.fillStyle = colour;
    rows.forEach((r, y) =>
      [...r].forEach(
        (ch, x) => ch === '#' && ctx.fillRect(x * cell, y * cell, cell, cell)
      )
    );
  }
  return cv;
}

const MOTION_FULL = [
  '..####..',
  '.#....#.',
  '#.####.#',
  '#.#..#.#',
  '#.#..#.#',
  '#.####.#',
  '.#....#.',
  '..####..',
];
const MOTION_REDUCED = [
  '........',
  '........',
  '.######.',
  '.#....#.',
  '.#....#.',
  '.######.',
  '........',
  '........',
];

const SOUND_ON = [
  '...#....',
  '..##..#.',
  '####.#.#',
  '####.#.#',
  '####.#.#',
  '####.#.#',
  '..##..#.',
  '...#....',
];
const SOUND_OFF = [
  '...#....',
  '..##....',
  '####.#.#',
  '####..#.',
  '####..#.',
  '####.#.#',
  '..##....',
  '...#....',
];

/** A coat hanger for the wardrobe button. */
const HANGER_ROWS = [
  '....##....',
  '...#..#...',
  '......#...',
  '.....#....',
  '....##....',
  '...#..#...',
  '..#....#..',
  '.#......#.',
  '##########',
];

/** The shortest time (ms) between two empty-BOOST answers (shake, blink, thunk). */
/** The bottom of a chip at the top edge (CSS px under the safe area): the knight above it fades the chip. */
const EDGE_TOAST_BOTTOM = 44;
const DENY_MS = 450;
const BOX = ['######', '#....#', '#....#', '#....#', '#....#', '######'];
const CHECK = ['.....##', '....##.', '#..##..', '####...', '.##....'];
const CROWN = ['#..#..#', '##.#.##', '#######', '#######', '.#####.'];

/** Each trait's wordless badge on the portrait (7 x 7): what makes the flier different. */
const TRAIT_ICONS: Record<Trait, readonly string[]> = {
  allround: [
    '......#',
    '.....#.',
    '....#..',
    '#..#...',
    '.##....',
    '.##....',
    '#..#...',
  ],
  glide: [
    '....###',
    '...####',
    '..####.',
    '.####..',
    '.###...',
    '.#.....',
    '#......',
  ],
  slide: [
    '.......',
    '####...',
    '.......',
    '.######',
    '.......',
    '..####.',
    '.......',
  ],
  heavy: [
    '..###..',
    '..#.#..',
    '.#####.',
    '#######',
    '#######',
    '#######',
    '.#####.',
  ],
  float: [
    '.......',
    '.#####.',
    '#.....#',
    '.#####.',
    '.......',
    '...#...',
    '..###..',
  ],
  blast: [
    '#..#..#',
    '.#.#.#.',
    '..###..',
    '#######',
    '..###..',
    '.#.#.#.',
    '#..#..#',
  ],
  bounce: [
    '#######',
    '.....#.',
    '...##..',
    '.##....',
    '...##..',
    '.....#.',
    '#######',
  ],
  boost: BOOST_ARROW,
};

export type HudActions = {
  /** The hanger: opens the wardrobe. */
  onWardrobe: () => void;
  onFlier: (id: FlierId) => void;
  onAgain: () => void;
  onPractice: () => void;
  /** The PUSH button pressed (pointer down). */
  onPush: () => void;
  onMotion: () => void;
  onSound: () => void;
};

/** The twist rule's time under the chip (ms), and the storage key of the last day and twist it showed for. */

/** DOM controls over the canvas. Pointer events on them never reach the canvas. */
export class Hud {
  private fliers: HTMLDivElement;
  private buttons = new Map<FlierId, HTMLButtonElement>();
  private result: HTMLDivElement;
  private resultBody: HTMLDivElement;
  private motion: HTMLButtonElement;
  private sound: HTMLButtonElement;
  private missions: HTMLDivElement;
  private toasts: HTMLDivElement;
  private practiceTag: HTMLDivElement;
  private practiceButton: HTMLButtonElement;
  private meter: HTMLButtonElement;
  private sockets: HTMLDivElement[] = [];
  /** performance.now() of the last empty-BOOST answer (pushDenied). */
  private deniedAt = -1e9;
  private keyHint: HTMLSpanElement;
  private shownPushes = -1;

  constructor(root: HTMLElement, actions: HudActions) {
    this.fliers = document.createElement('div');
    this.fliers.className = 'fliers';
    this.onFlier = actions.onFlier;
    // The wardrobe, beside the knights: a hanger, with a "new!" badge after a throw that unlocked something.
    this.hanger = document.createElement('button');
    this.hanger.type = 'button';
    this.hanger.className = 'portrait hanger';
    this.hanger.setAttribute('aria-label', 'Wardrobe');
    this.hanger.append(pixelIcon(HANGER_ROWS, '#2a2a7a', 3), this.hangerBadge);
    this.hangerBadge.className = 'hanger-new';
    this.hangerBadge.textContent = 'new!';
    this.hangerBadge.hidden = true;
    this.hanger.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.hanger.addEventListener('click', (e) => {
      e.stopPropagation();
      actions.onWardrobe();
    });
    // User, 2026-11-14: keep the aim simple. The hanger is not shown at the aim (the start screen has the wardrobe).
    void this.fliers;

    this.motion = document.createElement('button');
    this.motion.type = 'button';
    this.motion.className = 'icon motion';
    this.motion.addEventListener('click', actions.onMotion);
    // The sound button: on by default, remembered by the sound engine.
    this.sound = document.createElement('button');
    this.sound.type = 'button';
    this.sound.className = 'icon sound';
    this.sound.addEventListener('click', actions.onSound);

    this.result = document.createElement('div');
    this.result.className = 'result';
    this.result.hidden = true;
    this.resultBody = document.createElement('div');
    const again = document.createElement('button');
    again.type = 'button';
    again.textContent = 'Again';
    again.hidden = !import.meta.env.DEV;
    again.addEventListener('click', actions.onAgain);
    // After the day's scored throws: unlimited practice that never changes the score.
    this.practiceButton = document.createElement('button');
    this.practiceButton.type = 'button';
    this.practiceButton.className = 'practice-button';
    this.practiceButton.textContent = 'Practice';
    this.practiceButton.addEventListener('click', actions.onPractice);
    this.result.append(this.resultBody, this.practiceButton, again);

    this.missions = document.createElement('div');
    this.missions.className = 'missions';
    this.missions.hidden = true;
    this.toasts = document.createElement('div');
    this.toasts.className = 'toasts';
    // The twist chip is a button: a tap shows its rule again (and never aims).
    // It never takes keyboard focus: a focused button would eat the Space that locks the aim (noFocus.ts).
    this.twistTag = noKeyboardFocus(document.createElement('button'));
    this.twistTag.type = 'button';
    this.twistTag.className = 'twist-tag';
    this.twistTag.hidden = true;
    this.twistTag.addEventListener('pointerdown', (e) => e.stopPropagation());
    // Its rule is always on the chip: a tap on it only keeps the tap from reaching the aim.
    this.twistTag.addEventListener('click', (e) => e.stopPropagation());

    // The day's theme as a small mark in a corner, whenever the chip is not up: any capture shows the day.
    this.themeMark = document.createElement('div');
    this.themeMark.className = 'theme-mark';
    this.themeMark.hidden = true;

    this.practiceTag = document.createElement('div');
    this.practiceTag.className = 'practice-tag';
    this.practiceTag.hidden = true;

    // The push meter: up to three gem sockets, filled ones bright, with the key hint on a keyboard.
    // The PUSH button: the gem sockets on it show the charges. One press is one push, on pointer down.
    this.meter = document.createElement('button');
    this.meter.type = 'button';
    this.meter.className = 'push-meter';
    this.meter.setAttribute('aria-label', 'Boost');
    this.meter.hidden = true;
    this.meter.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      actions.onPush();
    });
    const sockets = document.createElement('div');
    sockets.className = 'sockets';
    for (let i = 0; i < 3; i++) {
      const s = document.createElement('div');
      s.className = 'socket';
      s.append(gemIcon(2));
      s.addEventListener('animationend', (e) => {
        if (e.animationName === 'socket-blink') s.classList.remove('blink');
      });
      this.sockets.push(s);
      sockets.append(s);
    }
    this.keyHint = document.createElement('span');
    this.keyHint.className = 'keycap';
    this.keyHint.textContent = 'SPACE';
    this.keyHint.hidden = true;
    // BOOST with a big up-and-forward arrow (user: "push is not clear what it does"): the word and the arrow say it.
    const label = document.createElement('span');
    label.className = 'push-label';
    label.textContent = 'BOOST';
    const boostArrow = pixelIcon(BOOST_ARROW, '#2a2a7a', 3);
    boostArrow.classList.add('boost-arrow');
    const top = document.createElement('span');
    top.className = 'boost-top';
    top.append(boostArrow, label);
    this.meter.append(top, sockets, this.keyHint);
    // The buttons' slide-in plays once: left on, it restarted whenever another animation on a button ended (SAVE!'s
    // beat at the landing sent BOOST below the screen and up again; QA 2026-11-17).
    this.meter.addEventListener('animationend', (e) => {
      if (e.animationName === 'btn-in') this.meter.classList.remove('enter');
    });

    root.append(
      this.fliers,
      this.motion,
      this.sound,
      this.missions,
      this.twistTag,
      this.themeMark,
      this.practiceTag,
      this.meter,
      this.toasts,
      this.result
    );
  }

  /** The flier choice shows from the player's second day (review 3: one flier until day 2). */
  fliersAllowed = true;

  private onFlier: (id: FlierId) => void;

  /** The day's fliers (fliers.ts dailyCast): a portrait each, with its trait's badge. */
  setCast(ids: readonly FlierId[]): void {
    this.buttons.clear();
    this.fliers.replaceChildren();
    for (const id of ids) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'portrait';
      b.setAttribute('aria-label', `${id} (${TRAIT[id]})`);
      const badge = document.createElement('span');
      badge.className = 'trait';
      badge.append(pixelIcon(TRAIT_ICONS[TRAIT[id]], '#2a2a7a', 2));
      b.append(portrait(id), badge);
      b.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.onFlier(id);
      });
      this.buttons.set(id, b);
      this.fliers.append(b);
    }
  }

  showFliers(visible: boolean, selected: FlierId): void {
    // A class, not `hidden`, so the row can slide out at launch and back in at the aim.
    this.fliers.classList.toggle('out', !visible || !this.fliersAllowed);
    for (const [id, b] of this.buttons)
      b.setAttribute('aria-pressed', String(id === selected));
  }

  showMotion(reduced: boolean): void {
    this.motion.replaceChildren(
      pixelIcon(reduced ? MOTION_REDUCED : MOTION_FULL, '#2a2a7a', 2)
    );
    this.motion.setAttribute(
      'aria-label',
      reduced ? 'Motion: reduced' : 'Motion: full'
    );
    this.motion.setAttribute('aria-pressed', String(reduced));
  }

  showSound(on: boolean): void {
    this.sound.replaceChildren(
      pixelIcon(on ? SOUND_ON : SOUND_OFF, '#2a2a7a', 2)
    );
    this.sound.setAttribute('aria-label', on ? 'Sound: on' : 'Sound: off');
    this.sound.setAttribute('aria-pressed', String(on));
  }

  /** `zones` is the zone count of the journey and `reached` the deepest zone index reached today. */
  showResult(
    distances: readonly number[],
    zones: number,
    reached: number,
    extra: {
      missions: readonly { label: string; done: boolean }[];
      crowned: boolean;
      record: { distance: number; day: string } | null;
      bestCombo: number;
      highest: number;
      highestEver: number;
    }
  ): void {
    const best = Math.max(...distances);
    const bestIndex = distances.indexOf(best);
    this.resultBody.replaceChildren();
    const title = document.createElement('div');
    title.className = 'result-best';
    title.textContent = `${group1(best)} m`;
    const list = document.createElement('ol');
    distances.forEach((d, i) => {
      const li = document.createElement('li');
      li.textContent = `${group1(d)} m${i === bestIndex ? '  ★' : ''}`;
      if (i === bestIndex) li.className = 'best';
      list.append(li);
    });
    // How far into the journey: one mark per zone, the reached ones filled.
    const marks = document.createElement('div');
    marks.className = 'zone-marks';
    for (let i = 0; i < zones; i++) {
      const m = document.createElement('span');
      m.className = i <= reached ? 'zone-mark reached' : 'zone-mark';
      marks.append(m);
    }
    const missions = document.createElement('div');
    missions.className = 'result-missions';
    for (const m of extra.missions) {
      const row = document.createElement('div');
      row.className = m.done ? 'mission done' : 'mission';
      row.append(
        pixelIcon(m.done ? CHECK : BOX, m.done ? '#943b1e' : '#2a2a7a', 2)
      );
      const s = document.createElement('span');
      s.textContent = m.label;
      row.append(s);
      missions.append(row);
    }
    if (extra.crowned) {
      const crown = document.createElement('div');
      crown.className = 'result-crown';
      crown.append(pixelIcon(CROWN, '#943b1e', 3));
      title.prepend(crown);
    }
    const stats = document.createElement('div');
    stats.className = 'result-stats';
    stats.textContent = `Best combo x${extra.bestCombo} · Highest ${group1(extra.highest)} m${extra.highest >= extra.highestEver - 0.05 && extra.highest > 0 ? ' ★' : ''}`;
    this.resultBody.append(title, marks, list, stats, missions);
    if (extra.record !== null) {
      const rec = document.createElement('div');
      rec.className = 'result-record';
      rec.textContent =
        extra.record.distance <= best + 0.05
          ? 'New personal record!'
          : `Your record: ${group1(extra.record.distance)} m`;
      this.resultBody.append(rec);
    }
    this.result.hidden = false;
  }

  /** The day's missions as chips under the throw helmets; null hides them. */
  showMissions(
    items:
      | readonly {
          label: string;
          progress: number;
          target: number;
          done: boolean;
        }[]
      | null
  ): void {
    if (items === null) {
      this.missions.classList.add('out');
      return;
    }
    this.missions.replaceChildren(
      ...items.map((m) => {
        const chip = document.createElement('div');
        chip.className = m.done ? 'mission done' : 'mission';
        chip.append(
          pixelIcon(m.done ? CHECK : BOX, m.done ? '#943b1e' : '#2a2a7a', 2)
        );
        const label = document.createElement('span');
        label.textContent = m.label;
        chip.append(label);
        if (!m.done && m.target > 1) {
          const prog = document.createElement('span');
          prog.className = 'mission-progress';
          prog.textContent = `${m.progress}/${m.target}`;
          chip.append(prog);
        }
        return chip;
      })
    );
    this.missions.hidden = false;
    this.missions.classList.remove('out');
  }

  /** Toasts waiting for the small lane, and when the one showing ends (performance.now ms). */
  private toastQueue: (() => void)[] = [];
  private toastUntil = 0;

  /** A mission chip is in the small lane now (the zone title waits for it). */
  toastShowing(): boolean {
    return performance.now() < this.toastUntil || this.toastQueue.length > 0;
  }

  /** Where the chips drop in: 'edge' in flight (the top edge, toasts.edge in game.css), else their aim place. */
  setSmallLaneTop(at: 'edge' | null): void {
    const v = at === 'edge' ? '' : this.aimToastTop();
    if (this.toasts.style.top !== v) this.toasts.style.top = v;
  }

  /**
   * In flight the chips sit small at the top edge; `knightTop` (CSS px, or null) is the knight's top: a chip whose
   * band he reaches fades back so it never covers him.
   */
  setToastEdge(on: boolean, knightTop: number | null): void {
    this.toasts.classList.toggle('edge', on);
    const faint = on && knightTop !== null && this.toastShowing() && knightTop < EDGE_TOAST_BOTTOM;
    this.toasts.classList.toggle('faint', faint);
  }

  /**
   * Out of flight (the aim): the chips sit under the Today card and the BOOST charges panel when they show
   * (r11polish: "Try the king this throw!" lay over both at 390 x 664), else at the CSS default. Measured only while
   * a chip shows.
   */
  private aimToastTop(): string {
    if (!this.toastShowing()) return this.toasts.style.top;
    // Layout reads force a layout after the frame's DOM writes: measure at most every AIM_TOP_MS while a chip shows.
    const now = performance.now();
    if (now - this.aimTopAt < AIM_TOP_MS) return this.aimTop;
    this.aimTopAt = now;
    this.aimTop = this.measureAimToastTop();
    return this.aimTop;
  }

  private aimTopAt = -Infinity;
  private aimTop = '';

  private measureAimToastTop(): string {
    const root = this.toasts.offsetParent;
    if (root === null) return '';
    const top0 = root.getBoundingClientRect().top;
    let clear = 0;
    const under = (e: Element | null): void => {
      if (e === null || (e as HTMLElement).hidden) return;
      const r = e.getBoundingClientRect();
      if (r.height > 0 && getComputedStyle(e).visibility !== 'hidden') clear = Math.max(clear, r.bottom - top0 + 8);
    };
    if (this.meter.classList.contains('aim')) under(this.meter);
    under(root.querySelector('.tt'));
    return clear > 0 ? `${Math.round(clear)}px` : '';
  }

  /**
   * A short message that drops in at the top: a mission done, or the crown for all three. One at a time in the small
   * lane (REVIEW-11 #6: two chips stacked over a blast); the next waits for the one showing.
   */
  toast(text: string, crown = false, flier?: FlierId): void {
    const show = (): void => this.showToast(text, crown, flier);
    if (performance.now() < this.toastUntil || this.toastQueue.length > 0) this.toastQueue.push(show);
    else show();
  }

  private showToast(text: string, crown: boolean, flier?: FlierId): void {
    const life = crown ? 2600 : 1900;
    this.toastUntil = performance.now() + life;
    setTimeout(() => this.toastQueue.shift()?.(), life + 60);
    const t = document.createElement('div');
    t.className = crown ? 'toast crown' : 'toast';
    if (crown) t.append(pixelIcon(CROWN, '#943b1e', 3));
    // A flier's turn: its head, not the mission tick (it is a note, not a done mission).
    else if (flier !== undefined) t.append(portrait(flier));
    else t.append(pixelIcon(CHECK, '#943b1e', 2));
    const s = document.createElement('span');
    s.textContent = text;
    t.append(s);
    this.toasts.append(t);
    // A flier's turn at the aim sits just over the fliers' row it names, clear of the aim arc (first1: "Try the monk
    // this throw!" lay across the dotted arc at 390x664 and 1280x800). One layout read per toast.
    if (flier !== undefined && !this.toasts.classList.contains('edge') && !this.fliers.hidden) {
      // Fixed to the view: the chips' column moves at the aim (aimToastTop). The fliers' row may still slide in (a
      // transform), so its layout place (offsetTop, untransformed) is used, not its box now.
      const par = this.fliers.offsetParent;
      if (par !== null && this.fliers.offsetHeight > 0) {
        const pr = par.getBoundingClientRect();
        const w = t.offsetWidth;
        const h = t.offsetHeight;
        t.style.position = 'fixed';
        t.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - w - 8, pr.left + this.fliers.offsetLeft)))}px`;
        t.style.top = `${Math.round(pr.top + this.fliers.offsetTop - h - 10)}px`;
      }
    }
    setTimeout(() => t.remove(), life);
  }

  /** The practice tag at the top: the score to beat; null hides it. */
  /** The practice tag shows at the aim only: in flight the readout owns the top. */
  practiceTagVisible(v: boolean): void {
    this.practiceTag.style.visibility = v ? '' : 'hidden';
  }

  showPractice(best: number | null): void {
    this.practiceTag.hidden = best === null;
    this.missions.classList.toggle('below', best !== null);
    if (best !== null)
      this.practiceTag.textContent = `Practice · beat ${group1(best)}\u00a0m`;
  }

  /**
   * The push meter: `n` filled sockets of three. `aim` lifts it above the
   * flier portraits; `pulse` when a push is ready and the knight falls.
   */
  showPushes(
    n: number | null,
    opts: { aim: boolean; pulse: boolean; keyboard: boolean; rest?: boolean }
  ): void {
    // At the stop the button fades out in place: no input is possible until the next aim.
    const rest = opts.rest === true;
    this.meter.classList.toggle('rest', rest);
    if (n === null) {
      this.meter.hidden = true;
      return;
    }
    // At the aim the meter is a small preview; in flight the BOOST button slides in.
    if (
      this.meter.hidden ||
      this.meter.classList.contains('aim') !== opts.aim
    ) {
      const b = this.meter;
      b.classList.remove('enter');
      void b.offsetWidth;
      // The slide-in plays once: left on, it restarted whenever another animation on the button ended (SAVE!'s
      // beat at the landing sent BOOST below the screen and up again; QA 2026-11-17).
      if (!opts.aim) b.classList.add('enter');
    }
    this.meter.hidden = false;
    this.meter.classList.toggle('empty', n === 0 && !opts.aim);
    this.meter.classList.toggle('aim', opts.aim);
    this.meter.classList.toggle('pulse', opts.pulse && n > 0);
    this.keyHint.hidden = !opts.keyboard;
    if (n !== this.shownPushes) {
      this.sockets.forEach((s, i) => {
        const was = s.classList.contains('full');
        s.classList.toggle('full', i < n);
        // A socket that just filled flashes.
        if (!was && i < n && this.shownPushes >= 0) {
          s.classList.remove('flash');
          void s.offsetWidth;
          s.classList.add('flash');
        }
        // A socket that was just spent pops its gem.
        if (was && i >= n && this.shownPushes >= 0) {
          s.classList.remove('spent');
          void s.offsetWidth;
          s.classList.add('spent');
        }
      });
      this.shownPushes = n;
    }
  }

  private warmShown = 1;
  /**
   * BOOST's warm-up after the launch (REVIEW-13 #2, tuning BOOST_LIVE): `u` from 0 (just left the bucket) to 1 (live).
   * Below 1 the button fills in from the left; the DOM is touched only when the step changes.
   */
  boostWarm(u: number): void {
    const q = u >= 1 ? 1 : Math.floor(u * 20) / 20;
    if (q === this.warmShown) return;
    this.warmShown = q;
    this.meter.classList.toggle('warming', q < 1);
    if (q < 1) this.meter.style.setProperty('--warm', q.toFixed(2));
    else this.meter.style.removeProperty('--warm');
  }

  /** The charges the button shows now (gems still flying to it are not counted). */
  shownCharges(): number {
    return Math.max(0, this.shownPushes);
  }

  /** A push tried with none left: the meter shakes. */
  /** A push landed: the button shows its press for a moment (keys and scene taps too). */
  pushPressed(): void {
    this.meter.classList.remove('pressed');
    void this.meter.offsetWidth;
    this.meter.classList.add('pressed');
    // Only for a moment: the class used to stay, so the button looked held down for the rest of the throw.
    window.clearTimeout(this.pressTimer);
    this.pressTimer = window.setTimeout(() => this.meter.classList.remove('pressed'), 110);
  }
  private pressTimer = 0;

  private dragonShown: string | null = null;
  /**
   * On the dragon (dragonRide.ts) BOOST is its one free fire dash: the button turns fire colours with a small FIRE DASH
   * tag while the dash is there, and greys once it is used (a tap then does nothing until the ride ends). null: the
   * normal button.
   */
  dragonMode(mode: 'dash' | 'used' | null, word = 'FIRE DASH'): void {
    // A creature ride (creatureRides.ts) uses the same look with its own action word on the tag (JUMP, LEAP, FLAP).
    const key = mode === null ? null : `${mode}:${word}`;
    if (key === this.dragonShown) return;
    this.dragonShown = key;
    const m = this.meter;
    m.classList.toggle('dragon', mode === 'dash');
    m.classList.toggle('dragon-used', mode === 'used');
    // The button always reads BOOST (REVIEW-11/12: "FLAP!", "JUMP!", "DASH!" made players unsure it was the same
    // action). The ride's own action shows as a small tag on the button's top edge instead.
    let tag = m.querySelector<HTMLElement>('.ride-tag');
    if (tag === null) {
      tag = document.createElement('span');
      tag.className = 'ride-tag';
      m.append(tag);
    }
    tag.hidden = mode === null;
    if (mode !== null) tag.textContent = word.replace(/!$/, '');
  }

  /** The BOOST button's box in CSS pixels while it is live in flight (not the aim preview, not resting), or null. */
  boostRect(): DOMRect | null {
    const m = this.meter;
    if (m.hidden || m.classList.contains('aim') || m.classList.contains('rest')) return null;
    return this.rectOf(m);
  }

  /** The PUSH button's centre in CSS pixels, for the first-throw hint. */
  pushCentre(): { x: number; y: number } | null {
    if (this.meter.hidden) return null;
    const r = this.rectOf(this.meter);
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  private hinted: 'push' | 'hop' | null = null;
  private hanger!: HTMLButtonElement;
  private readonly hangerBadge = document.createElement('span');

  /** The "new!" badge on the wardrobe button. */
  showWardrobeNew(on: boolean): void {
    this.hangerBadge.hidden = !on;
  }
  /** Element rectangles read from the layout at most every 200 ms (they were read several times a frame). */
  private rects = new Map<HTMLElement, { at: number; r: DOMRect }>();
  private rectOf(e: HTMLElement): DOMRect {
    const now = performance.now();
    const hit = this.rects.get(e);
    if (hit !== undefined && now - hit.at < 200) return hit.r;
    const r = e.getBoundingClientRect();
    this.rects.set(e, { at: now, r });
    return r;
  }
  private readonly twistTag: HTMLButtonElement;
  private twistShown: TwistId | null | undefined = undefined;
  private readonly themeMark: HTMLDivElement;
  private markShown: TwistId | null | undefined = undefined;
  private markAim = false;

  /** The theme's small corner mark (its chip icon); null hides it. */
  showThemeMark(id: TwistId | null, day?: string, aim = false): void {
    // At the aim the flier cards hold the bottom left (REVIEW-12 #9: the mark covered the knight's card): bottom right.
    if (aim !== this.markAim) {
      this.markAim = aim;
      this.themeMark.classList.toggle('at-aim', aim);
    }
    if (id === this.markShown) return;
    this.markShown = id;
    this.themeMark.hidden = id === null;
    if (id === null) return;
    this.themeMark.replaceChildren(twistIcon(id, 2, 'theme-mark-icon'));
    this.themeMark.setAttribute('aria-label', `Today: ${twistName(id, day)}`);
  }

  /**
   * The day's twist on the aim screen: the icon, its two words, and its rule in a few words under them, always
   * (user, 2026-11-17: the rule showed for 3 s once a day and players missed it); null hides it.
   */
  showTwist(id: TwistId | null, day?: string): void {
    if (id === this.twistShown) return;
    this.twistShown = id;
    this.twistTag.hidden = id === null;
    if (id === null) return;
    this.twistTag.replaceChildren(twistChip(id, 2, 'twist-chip', true, day));
    this.twistTag.setAttribute('aria-label', `Today's theme: ${twistName(id, day)}. ${twistRule(id, day)}`);
  }

  /** tutorial.ts: its aim labels held back the old timed rule box; the rule now lives on the chip, so nothing waits. */
  holdTwistRule(_on: boolean): void {}

  /** The first throws' flight hint on the BOOST button itself (the canvas glove would sit under the DOM button). */
  /** The BOOST label's own words for now (the glide's goal: "Tap: hop past 500!"), or null for the usual hint. */
  boostLabel(text: string | null): void {
    if (text === this.labelText) return;
    this.labelText = text;
    this.hinted = 'refresh' as unknown as 'push';
    this.hint(this.lastHint);
  }

  private labelText: string | null = null;
  /** Key words in the hints ("Press SPACE!" for "Tap BOOST!"): a keyboard or a desktop pointer (GameScene.keyboard). */
  private keys = false;

  /** Switches the hints to key words (or back), rewriting a label that shows. */
  setKeys(on: boolean): void {
    if (on === this.keys) return;
    this.keys = on;
    this.hinted = 'refresh' as unknown as 'push';
    this.hint(this.lastHint);
  }
  private lastHint: 'push' | 'hop' | null = null;

  /** 'push': falling, "Falling? Tap BOOST!"; 'hop': on or just over the ground, "Tap: hop!" (REVIEW-15 #4); null: none. */
  hint(which: 'push' | 'hop' | null): void {
    this.lastHint = which;
    if (which === this.hinted) return;
    this.hinted = which;
    this.meter.classList.toggle('hint-tap', which !== null);
    // Player feedback (2026-11-16): new players did not see that they could boost; the ring alone was not enough.
    let label = this.meter.querySelector<HTMLElement>('.boost-label');
    if (label === null) {
      label = document.createElement('div');
      label.className = 'boost-label';
      label.textContent = boostWords(this.keys);
      this.meter.append(label);
    }
    label.textContent = this.labelText ?? (which === 'hop' ? hopWords(this.keys) : boostWords(this.keys));
    label.hidden = which === null && this.labelText === null;
    if (this.labelSize === null && !label.hidden) this.labelFresh = true;
    this.labelSize = label.hidden ? null : { w: label.offsetWidth, h: label.offsetHeight };
    if (label.hidden) this.liftBoostLabel(0);
  }

  /** The BOOST label's measured size while it shows (once per text: no layout read each frame), or null. */
  private labelSize: { w: number; h: number } | null = null;
  private labelLift = 0;

  /** The BOOST label's box in CSS px without its rise, while it shows, or null. */
  boostLabelRect(): { left: number; right: number; top: number; bottom: number } | null {
    if (this.labelSize === null || this.meter.hidden) return null;
    const m = this.rectOf(this.meter);
    const bottom = m.top - 10;
    return { left: m.right - this.labelSize.w, right: m.right, top: bottom - this.labelSize.h, bottom };
  }

  /** Raises the BOOST label by `px` CSS px (eased by CSS): over a name sign or post board, never on one. */
  liftBoostLabel(px: number): void {
    const fresh = this.labelFresh;
    this.labelFresh = false;
    if (px === this.labelLift && !fresh) return;
    const label = this.meter.querySelector<HTMLElement>('.boost-label');
    if (label === null) return;
    // It rises at once (never slides over a board coming in), and eases back down (CSS).
    label.style.transition = fresh || px > this.labelLift ? 'none' : '';
    this.labelLift = px;
    label.style.translate = px === 0 ? '' : `0 ${-px}px`;
  }

  /** The BOOST label just appeared: its first rise is instant. */
  private labelFresh = false;

  private nudgeTimer = 0;
  /** A short, small "BOOST!" by the button with one ring pulse (boostNudge.ts: one push now would reach a bomb). */
  /** One ring pulse round the BOOST button, no word (REVIEW-12 #2: the ending's first SAVE!). */
  pulseBoost(): void {
    this.meter.classList.remove('nudge');
    void this.meter.offsetWidth;
    this.meter.classList.add('nudge');
    window.clearTimeout(this.nudgeTimer);
    this.nudgeTimer = window.setTimeout(() => this.meter.classList.remove('nudge'), 1300);
  }

  nudgeBoost(): void {
    let label = this.meter.querySelector<HTMLElement>('.boost-nudge');
    if (label === null) {
      label = document.createElement('div');
      label.className = 'boost-nudge';
      label.textContent = 'BOOST!';
      this.meter.append(label);
    }
    label.hidden = false;
    this.meter.classList.remove('nudge');
    void this.meter.offsetWidth;
    this.meter.classList.add('nudge');
    window.clearTimeout(this.nudgeTimer);
    this.nudgeTimer = window.setTimeout(() => {
      this.meter.classList.remove('nudge');
      if (label !== null) label.hidden = true;
    }, 1300);
  }

  /** A socket flashes (a star line's stars arriving). */
  flashSocket(i: number): void {
    const s = this.sockets[i];
    if (s === undefined) return;
    s.classList.remove('flash');
    void s.offsetWidth;
    s.classList.add('flash');
  }

  /**
   * A tap with no charges left: the button shakes a little and the empty sockets blink once. At most once per
   * DENY_MS, so a mashing player gets one calm answer, not a buzz. True when it played (the caller adds the sound).
   */
  pushDenied(): boolean {
    const now = performance.now();
    if (this.meter.hidden || now - this.deniedAt < DENY_MS) return false;
    this.deniedAt = now;
    this.meter.classList.remove('shake');
    for (const s of this.sockets) s.classList.remove('blink');
    void this.meter.offsetWidth;
    this.meter.classList.add('shake');
    for (const s of this.sockets) if (!s.classList.contains('full')) s.classList.add('blink');
    return true;
  }

  /** The centre of socket i in CSS pixels, for a gem flying into it. */
  socketCentre(i: number): { x: number; y: number } | null {
    const s = this.sockets[Math.max(0, Math.min(2, i))];
    if (s === undefined || this.meter.hidden) return null;
    const r = this.rectOf(s);
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  hideResult(): void {
    this.result.hidden = true;
  }
}
