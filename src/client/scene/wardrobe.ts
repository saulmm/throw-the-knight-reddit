/**
 * The wardrobe: a sheet over the game, opened from the hanger (the flier row
 * at the aim, the start screen). Slot tabs, a grid of the slot's items, a
 * live preview of the knight on the catapult with the commander and the
 * flag, and the wallet. Owned items wear on a tap; items for sale show a
 * price and Buy; locked ones show a silhouette and how to earn them.
 * State comes from the API (net.wardrobe); every change goes through the
 * session (the server's for a logged-in player, the device's otherwise).
 */
import { canBuy, catalogue, cosmetic, SLOTS, type Cosmetic, type Loadout, type Slot } from '../../shared/unlocks';
import { emptyWardrobe, viewOf, type WardrobeView } from '../../shared/wardrobe';
import { atlas, drawFrame, drawIcon, drawKnight, iconAtlases, knightAnims, loadImage, loadKnightLayers } from '../cosmetics/compose';
import type { GameScene } from './GameScene';
import { gameSession, takeWardrobe } from './net';
import { pixelIcon } from './hud';

const RARITY_COLOUR: Record<Cosmetic['rarity'], string> = { common: '#afb7c7', rare: '#5584e0', epic: '#b44cff', legendary: '#fac832' };
const SLOT_LABEL: Record<Slot, string> = { helmet: 'Helmet', plume: 'Plume', cape: 'Cape', armour: 'Armour', trail: 'Trail', flag: 'Flag', catapult: 'Catapult', commander: 'Commander' };
const STAR = ['...#...', '..###..', '#######', '.#####.', '.##.##.', '##...##'];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls !== '') e.className = cls;
  e.append(...kids);
  return e;
}

function canvas(w: number, h: number, cls = ''): HTMLCanvasElement {
  const cv = el('canvas', cls);
  const dpr = Math.max(1, Math.round(window.devicePixelRatio || 1));
  cv.width = w * dpr;
  cv.height = h * dpr;
  cv.style.width = `${w}px`;
  cv.style.height = `${h}px`;
  return cv;
}

class Wardrobe {
  private readonly gs: GameScene;
  get scene(): GameScene {
    return this.gs;
  }
  private root: HTMLDivElement | null = null;
  private slot: Slot = 'helmet';
  private selected: string | null = null;
  private raf = 0;
  private busy = false;

  constructor(gs: GameScene) {
    this.gs = gs;
  }

  private get view(): WardrobeView {
    return this.gs.net.wardrobe ?? viewOf(emptyWardrobe());
  }

  isOpen(): boolean {
    return this.root !== null;
  }

  async open(): Promise<void> {
    if (this.root !== null) return;
    const gs = this.gs;
    gs.sfxMap.uiTap();
    const hud = document.getElementById('hud');
    if (hud === null) return;
    const back = el('div', 'wd-backdrop');
    back.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.close();
    });
    const panel = el('div', 'wd-panel');
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root = el('div', 'wd-wrap', back, panel);
    hud.append(this.root);
    // Everything the sheet draws, before it draws (the images are small).
    await Promise.all([loadKnightLayers(), loadImage('trails'), loadImage('flags'), ...catalogue().filter((c) => c.slot === 'catapult' || c.slot === 'commander').map((c) => loadImage(c.id))]);
    if (this.root === null) return;
    this.render();
    this.animate();
    // Opening clears the "new!" marks from the hanger; the tiles keep theirs until the next open.
    this.seenAtOpen = new Set(gs.net.unseen);
    gs.net.unseen = [];
    gs.bus.emit('wardrobeSeen', {});
  }

  private seenAtOpen = new Set<string>();

  close(): void {
    const r = this.root;
    if (r === null) return;
    this.root = null;
    cancelAnimationFrame(this.raf);
    this.gs.sfxMap.uiTap();
    r.classList.add('wd-out');
    setTimeout(() => r.remove(), 180);
  }

  private render(): void {
    const panel = this.root?.querySelector<HTMLDivElement>('.wd-panel');
    if (panel === undefined || panel === null) return;
    const v = this.view;
    // Head: title, the wallet, close.
    const star = pixelIcon(STAR, '#fac832', 2);
    const close = el('button', 'wd-close', '✕');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', () => this.close());
    const head = el('div', 'wd-head', el('span', 'wd-title', 'Wardrobe'), el('span', 'wd-wallet', star, el('b', '', `${v.wallet.stars}`)), close);
    // The preview: commander, catapult with the knight in the cup, and the flag.
    const preview = canvas(300, 112, 'wd-preview');
    // Slot tabs: the worn item's icon in each.
    const tabs = el('div', 'wd-tabs');
    for (const s of SLOTS) {
      const worn = cosmetic(v.loadout[s]);
      const b = el('button', s === this.slot ? 'wd-tab wd-on' : 'wd-tab');
      b.type = 'button';
      b.setAttribute('aria-label', SLOT_LABEL[s]);
      const ic = canvas(28, 28);
      if (worn !== undefined) drawIcon(ic, worn, 28);
      b.append(ic);
      if (catalogue().some((c) => c.slot === s && this.seenAtOpen.has(c.id))) b.append(el('i', 'wd-dot'));
      b.addEventListener('click', () => {
        this.slot = s;
        this.selected = null;
        this.gs.sfxMap.uiTap();
        this.render();
      });
      tabs.append(b);
    }
    // The grid of the slot's items.
    const grid = el('div', 'wd-grid');
    for (const item of catalogue().filter((c) => c.slot === this.slot)) grid.append(this.tile(item, v));
    // The details line: the selected item (or the worn one) and its action.
    const detail = this.detail(v);
    panel.replaceChildren(head, preview, el('div', 'wd-slot-name', SLOT_LABEL[this.slot]), tabs, grid, detail);
    this.drawPreview(0);
  }

  private tile(item: Cosmetic, v: WardrobeView): HTMLButtonElement {
    const owned = v.owned.includes(item.id);
    const worn = v.loadout[item.slot] === item.id;
    const secret = item.unlock.kind === 'secret' && !owned;
    const b = el('button', `wd-tile${worn ? ' wd-worn' : ''}${owned ? '' : ' wd-locked'}${this.selected === item.id ? ' wd-sel' : ''}`);
    b.type = 'button';
    b.style.borderColor = RARITY_COLOUR[item.rarity];
    b.setAttribute('aria-label', secret ? 'Secret item' : item.name);
    const ic = canvas(44, 44);
    if (secret) b.append(el('span', 'wd-q', '?'));
    else {
      drawIcon(ic, item, 44, !owned && item.unlock.kind !== 'buy');
      if (!owned && item.unlock.kind === 'buy') ic.style.opacity = '0.55';
      b.append(ic);
    }
    if (!owned && item.unlock.kind === 'buy' && item.cost !== undefined) b.append(el('span', 'wd-price', `★${item.cost}`));
    if (!owned && item.unlock.kind === 'chest') b.append(el('span', 'wd-chest', '🎁'));
    if (this.seenAtOpen.has(item.id)) b.append(el('span', 'wd-new', 'new!'));
    b.addEventListener('click', () => void this.pick(item));
    return b;
  }

  private detail(v: WardrobeView): HTMLDivElement {
    const id = this.selected ?? v.loadout[this.slot];
    const item = cosmetic(id);
    if (item === undefined) return el('div', 'wd-detail');
    const owned = v.owned.includes(item.id);
    const name = item.unlock.kind === 'secret' && !owned ? 'Secret' : item.name;
    const line = el('div', 'wd-line');
    if (owned) line.append(v.loadout[item.slot] === item.id ? 'Wearing' : 'Tap to wear');
    else if (item.unlock.kind === 'buy') line.append(`${item.cost ?? 0} stars`);
    else if (item.unlock.kind === 'milestone') line.append(item.unlock.label, ...this.progressOf(item, v));
    else if (item.unlock.kind === 'secret') line.append(`"${item.unlock.hint}"`);
    else if (item.unlock.kind === 'chest') line.append('From the crown chest');
    const d = el('div', 'wd-detail', el('div', 'wd-name', el('i', 'wd-rarity', item.rarity), name), line);
    if (!owned && item.unlock.kind === 'buy') {
      const buy = el('button', 'wd-buy', 'Buy');
      buy.type = 'button';
      buy.disabled = !canBuy(v.wallet, item, v.owned) || this.busy;
      buy.addEventListener('click', () => void this.buy(item));
      d.append(buy);
    }
    return d;
  }

  /** A count rule shows its progress, for example "37 / 200". */
  private progressOf(item: Cosmetic, v: WardrobeView): string[] {
    if (item.unlock.kind !== 'milestone') return [];
    const r = item.unlock.rule;
    if (r.stat === 'shortestThrow' || r.atLeast <= 1) return [];
    const have = Math.floor(v.progress[r.stat]);
    const fmt = (n: number): string => (r.stat === 'distanceTotal' ? `${Math.floor(n / 1000)} km` : `${n}`);
    return [` · ${fmt(Math.min(have, r.atLeast))} / ${fmt(r.atLeast)}`];
  }

  private async pick(item: Cosmetic): Promise<void> {
    const v = this.view;
    this.gs.sfxMap.uiTap();
    if (!v.owned.includes(item.id) || this.busy) {
      this.selected = item.id;
      this.render();
      return;
    }
    this.selected = item.id;
    await this.equip({ ...v.loadout, [item.slot]: item.id });
  }

  private async equip(loadout: Loadout): Promise<void> {
    const gs = this.gs;
    // Wear it at once; the API's answer replaces the state (it keeps any slot it refuses).
    if (gs.net.wardrobe !== null) gs.net.wardrobe = { ...gs.net.wardrobe, loadout };
    this.render();
    gs.bus.emit('loadoutChanged', {});
    this.busy = true;
    const r = await gameSession()?.equip(loadout);
    this.busy = false;
    if (r !== null && r !== undefined) takeWardrobe(gs, r.wardrobe, undefined);
    if (this.root !== null) this.render();
    gs.bus.emit('loadoutChanged', {});
  }

  private async buy(item: Cosmetic): Promise<void> {
    const gs = this.gs;
    if (this.busy) return;
    this.busy = true;
    this.render();
    const r = await gameSession()?.buyItem(item.id);
    this.busy = false;
    if (r !== null && r !== undefined) {
      takeWardrobe(gs, r.wardrobe, undefined);
      gs.sfxMap.play('missionDone');
      await this.equip({ ...r.wardrobe.loadout, [item.slot]: item.id });
      return;
    }
    if (this.root !== null) this.render();
  }

  /** The preview's knight plays `loaded`, then `cheer`, in a loop. */
  private animate(): void {
    const t0 = performance.now();
    const step = (now: number): void => {
      if (this.root === null) return;
      this.drawPreview((now - t0) / (1000 / 60));
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  private drawPreview(tick: number): void {
    const cv = this.root?.querySelector<HTMLCanvasElement>('.wd-preview');
    const ctx = cv?.getContext('2d');
    if (cv === undefined || cv === null || ctx === null || ctx === undefined) return;
    const v = this.view;
    const l = v.loadout;
    const dpr = cv.width / 300;
    const k = Math.max(1, Math.round(2 * dpr));
    ctx.clearRect(0, 0, cv.width, cv.height);
    const ground = cv.height - 4 * dpr;
    // Commander (feet on the ground) and the catapult with the knight in its cup.
    const cmd = atlas(l.commander).points['feet'] as [number, number];
    drawFrame(ctx, l.commander, 'idle-0', 10 * dpr, ground - (cmd[1] + 1) * k, k);
    const cat = atlas(l.catapult).points as { ground: number; cups: [number, number][] };
    const cx = 72 * dpr;
    const cy = ground - (cat.ground + 1) * k;
    drawFrame(ctx, l.catapult, 'base-0', cx, cy, k);
    drawFrame(ctx, l.catapult, 'arm-0', cx, cy, k);
    const cup = cat.cups[0] ?? [60, 6];
    // Loaded, then a cheer, in a loop of about four seconds.
    const anims = knightAnims();
    const loopTicks = 240;
    const t = tick % loopTicks;
    const frame = t < 170 ? `loaded-${Math.floor(t / 12) % (anims['loaded']?.count ?? 1)}` : `cheer-${Math.floor(t / 10) % (anims['cheer']?.count ?? 1)}`;
    drawKnight(ctx, l, frame, cx + (cup[0] - 24) * k, cy + (cup[1] - 31) * k, k);
    drawFrame(ctx, l.catapult, 'front-0', cx, cy, k);
    // The landing flag and a trail sample.
    const flag = `${l.flag}-${Math.floor(tick / 10) % 4}`;
    drawFrame(ctx, 'flags', flag, cv.width - 40 * dpr, ground - 36 * k, k);
    const trail = `${l.trail}-${Math.floor(tick / 6) % 5}`;
    drawFrame(ctx, 'trails', trail, cv.width - 80 * dpr, 16 * dpr, k);
    void iconAtlases;
  }
}

let ui: Wardrobe | null = null;

/** Creates the wardrobe for this scene (wardrobeEntry.ts calls it before each open; a new scene gets a new one). */
export function installWardrobe(gs: GameScene): void {
  if (ui?.scene !== gs) ui = new Wardrobe(gs);
}

export function openWardrobe(): void {
  void ui?.open();
}

export function wardrobeOpen(): boolean {
  return ui?.isOpen() === true;
}
