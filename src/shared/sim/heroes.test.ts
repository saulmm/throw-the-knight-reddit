import { describe, expect, it } from 'vitest';
import { generateField } from './field';
import { createState, FIREWORK_RACK, heroShape, heroTouch, reachBatch, STAMPEDE_HERD, step } from './sim';
import { dailyCast } from './fliers';
import { ARMED, FLIER_RADIUS, FLIERS, HERO, HERO_REACH, HERO_REACH2, SKY_DRAGON } from './tuning';
import { THEME_IDS } from './twist';
import { dayZones } from './zones';
import { heightAt } from './terrain';
import type { Field } from './types';

const DAY = '2026-11-21';

describe('theme hero things (heroes.ts)', () => {
  it('stand only on a theme day: HERO count, sorted, apart, the first inside firstBy', () => {
    // A day before the themes without a twist (2026-11-18): no hero things.
    expect(generateField('2026-11-18').heroes).toBeUndefined();
    // A twist day before the themes (2026-11-16, Low Gravity) keeps its field: no hero things.
    expect(generateField('2026-11-16').heroes).toBeUndefined();
    for (const id of THEME_IDS) {
      const f = generateField(DAY, [], id);
      const hs = heroShape(id);
      const list = f.heroes ?? [];
      expect(list.length, id).toBe(hs?.count);
      // A ground thing's early ones stand HERO.earlyApart apart; every other pair HERO.apart.
      const gap = hs?.shape === 'column' ? HERO.earlyApart : HERO.apart;
      for (let i = 1; i < list.length; i++) expect(list[i]!.x - list[i - 1]!.x, id).toBeGreaterThanOrEqual(gap - 1e-9);
      expect(list[0]!.x, id).toBeLessThanOrEqual(HERO.firstBy);
      // A ground thing's early ones: at least two inside firstBy.
      if (hs?.shape === 'column') expect(list.filter((h) => h.x <= HERO.firstBy).length, id).toBeGreaterThanOrEqual(2);
      expect(generateField(DAY, [], id).heroes, id).toEqual(list);
    }
  });

  it('kick him on once, at least the theme speed, as a combo step', () => {
    // Red Dragon Day's thing is a ride, not a kick (its own test below).
    for (const id of THEME_IDS.filter((t) => t !== 'redDragon')) {
      const hs = heroShape(id)!;
      // A flat empty field with one hero thing on his line, low enough that the throw meets it early.
      const y = hs.shape === 'circle' ? 6 : 0;
      const field: Field = { day: DAY, wind: 0, length: 3000, objects: [], terrain: { xs: [0], hs: [0] }, stars: [], gems: [], slicks: [], twist: id, heroes: [{ x: 30, y }] };
      const s = createState({ day: DAY, flier: 'knight', power: 1000, angle: 400, inputs: [] }, field);
      s.armed = true;
      s.x = 20;
      s.y = y === 0 ? 1 : y;
      s.vx = 30;
      s.vy = 0;
      s.grounded = y === 0;
      let hit = -1;
      for (let i = 0; i < 240 && hit < 0; i++) {
        step(s, { input: null });
        hit = s.events.findIndex((e) => e.type === 'hero');
      }
      expect(hit, id).toBeGreaterThanOrEqual(0);
      const n = Math.sqrt(1 + hs.tan * hs.tan);
      expect(s.vx, id).toBeGreaterThanOrEqual(29);
      expect(s.vy, id).toBeGreaterThan(0);
      // At least the kick's speed, per flier and the launch's drive, on the axis it pushes most (never slower).
      const k = (FLIERS.knight.pushScale / FLIERS.balanced.pushScale) * s.drive;
      expect(Math.hypot(s.vx, s.vy), id).toBeGreaterThanOrEqual((hs.speed / n) * k * 0.99);
      for (let i = 0; i < 600; i++) step(s, { input: null });
      expect(s.events.filter((e) => e.type === 'hero').length, id).toBe(1);
    }
  });

  it('kick at ARMED.plain of their speed unarmed, in full after a BOOST, never slowing him (REVIEW-11)', () => {
    const field: Field = { day: DAY, wind: 0, length: 3000, objects: [], terrain: { xs: [0], hs: [0] }, stars: [], gems: [], slicks: [], twist: 'kingsDay', heroes: [{ x: 30, y: 6 }] };
    const kick = (armed: boolean): number => {
      const s = createState({ day: DAY, flier: 'knight', power: 1000, angle: 400, inputs: [] }, field);
      s.armed = armed;
      s.x = 20;
      s.y = 6;
      s.vx = 30;
      s.vy = 0;
      s.grounded = false;
      for (let i = 0; i < 240 && !s.events.some((e) => e.type === 'hero'); i++) step(s, { input: null });
      expect(s.vx).toBeGreaterThanOrEqual(29);
      return Math.hypot(s.vx, s.vy);
    };
    const full = kick(true);
    const plain = kick(false);
    expect(plain).toBeLessThan(full);
    expect(plain).toBeGreaterThanOrEqual(full * ARMED.plain * 0.97);
  });

  it('make the batch 2 chip rules true: the thing in every zone, more balloons, three boosts', () => {
    for (const day of ['2026-11-21', '2026-12-01']) {
      for (const [id, kind] of [['rocketDay', 'rocket'], ['cannonDay', 'cannon'], ['bellDay', 'bell']] as const) {
        const f = generateField(day, [], id);
        for (const z of dayZones(day, f.length)) expect(f.objects.some((o) => o.kind === kind && o.x >= z.startM && o.x < z.endM), `${id} ${day} ${z.name}`).toBe(true);
      }
      const hanging = (f: Field): number => f.objects.filter((o) => o.kind === 'pot' && o.y - heightAt(f.terrain, [], o.x) > 2).length;
      expect(hanging(generateField(day, [], 'bombRain')), day).toBeGreaterThanOrEqual(2 * hanging(generateField(day, [], null)));
      expect(createState({ day, flier: 'knight', power: 900, angle: 400, inputs: [] }, generateField(day, [], 'boostDay')).charges, day).toBe(3);
    }
  });

  it('meet him only where they are drawn (column things follow their outline)', () => {
    const ramp = heroShape('slippery')!;
    // Over the ramp's low left end, well under its top but above the ice: no hit; on the slope and at the lip: a hit.
    expect(heroTouch('slippery', -ramp.hw + 0.5, ramp.top * 0.5)).toBe(false);
    expect(heroTouch('slippery', -ramp.hw + 0.5, 1)).toBe(true);
    expect(heroTouch('slippery', ramp.hw - 0.3, ramp.top - 0.5)).toBe(true);
    const spring = heroShape('bouncy')!;
    // Under the cap's overhang, beside the stem: no hit; on the cap's dome or the stem: a hit.
    expect(heroTouch('bouncy', spring.hw * 0.95, 2)).toBe(false);
    expect(heroTouch('bouncy', 0, spring.top - 0.5)).toBe(true);
    expect(heroTouch('bouncy', 0, 2)).toBe(true);
    const bell = heroShape('bellDay')!;
    // Beside the roof's point: no hit; the shaft: a hit.
    expect(heroTouch('bellDay', bell.hw + 0.5, bell.top - 0.3)).toBe(false);
    expect(heroTouch('bellDay', bell.hw - 0.5, 2)).toBe(true);
    const cannon = heroShape('cannonDay')!;
    // The barrel's mouth sticks out forward and up past the tower; the air over the tower's back: no hit.
    expect(heroTouch('cannonDay', cannon.hw * 1.05, cannon.top - cannon.hw * 0.9 + 3.3)).toBe(true);
    expect(heroTouch('cannonDay', -cannon.hw, cannon.top + 2)).toBe(false);
  });

  it('make the batch 3 rules true: a red dragon ride, five golden bombs, lava in every zone, the geyser shape', () => {
    // Red Dragon Day: touching a red dragon starts the dragon ride (mount), once, and the day's dragon stays.
    const field: Field = { day: DAY, wind: 0, length: 3000, objects: [], terrain: { xs: [0], hs: [0] }, stars: [], gems: [], slicks: [], twist: 'redDragon', heroes: [{ x: 30, y: 15 }] };
    const s = createState({ day: DAY, flier: 'knight', power: 1000, angle: 400, inputs: [] }, field);
    Object.assign(s, { x: 20, y: 15, vx: 30, vy: 0, grounded: false });
    for (let i = 0; i < 60 && s.mount === 0; i++) step(s, { input: null });
    expect(s.mount).toBeGreaterThan(0);
    expect(s.dragonUsed).toBe(false);
    expect(s.events.some((e) => e.type === 'dragonBoard') && s.events.some((e) => e.type === 'hero')).toBe(true);
    for (let i = 0; i < 900; i++) step(s, { input: null });
    expect(s.events.filter((e) => e.type === 'dragonToss').length).toBe(1);
    expect(s.farX).toBeGreaterThan(200);
    // REVIEW-13 #7: the red dragon's fire ride is longer than the everyday one, and its toss stronger.
    const board = s.events.find((e) => e.type === 'dragonBoard');
    const toss = s.events.find((e) => e.type === 'dragonToss');
    expect((toss?.tick ?? 0) - (board?.tick ?? 0)).toBe(SKY_DRAGON.redTicks);
    expect(SKY_DRAGON.redTicks).toBeGreaterThan(SKY_DRAGON.ticks);
    const tossSpeed = (red: boolean): number => {
      const plain: Field = { ...field, heroes: [] };
      delete plain.twist;
      const t = createState({ day: DAY, flier: 'knight', power: 1000, angle: 400, inputs: [] }, red ? field : plain);
      // Riding, the last tick before the toss: the toss line alone (no object ahead to aim at).
      Object.assign(t, { x: 100, y: 30, vx: 85, vy: 0, grounded: false, mount: 1, mountT: 100, mountY: 30, mountVx: 30 });
      step(t, { input: null });
      return Math.hypot(t.vx, t.vy);
    };
    expect(tossSpeed(true)).toBeGreaterThan(tossSpeed(false) * 1.2);
    for (const day of ['2026-11-25', '2026-12-01']) {
      const g = generateField(day, [], 'goldenDay');
      expect(g.heroes?.length, day).toBe(5);
      expect(g.objects.some((o) => o.kind === 'jackpot'), day).toBe(false);
      const l = generateField(day, [], 'lavaDay');
      for (const z of dayZones(day, l.length)) if (z.endM <= l.length - 300) expect((l.lavas ?? []).some((p) => p.x0 >= z.startM && p.x0 < z.endM), `${day} ${z.name}`).toBe(true);
    }
    const lava = heroShape('lavaDay')!;
    expect(heroTouch('lavaDay', 0, lava.top - 0.5)).toBe(true);
    expect(heroTouch('lavaDay', lava.hw * 0.5 + FLIER_RADIUS + 0.3, 7)).toBe(false);
    expect(heroTouch('lavaDay', lava.hw * 0.5 + FLIER_RADIUS - 0.3, 7)).toBe(true);
    expect(heroTouch('lavaDay', lava.hw - 0.3, 0.5)).toBe(true);
  });

  it('make the batch 4 rules true: the king in the cast, a firework and a spring bomb in every zone, drawn shapes', () => {
    // King's Day (2026-12-10): the king is in the cast for everyone; other days keep their seeded cast.
    expect(dailyCast('2026-12-10').slice(0, 2)).toEqual(['knight', 'king']);
    expect(new Set(dailyCast('2026-12-10')).size).toBe(3);
    expect(dailyCast('2026-11-21')).toEqual(dailyCast('2026-11-21'));
    for (const day of ['2026-12-03', '2026-12-05']) {
      for (const [id, kind] of [['fireworkNight', 'firework'], ['springDay', 'spring']] as const) {
        const f = generateField(day, [], id);
        for (const z of dayZones(day, f.length)) if (z.endM <= f.length - 300) expect(f.objects.some((o) => o.kind === kind && o.x >= z.startM && o.x < z.endM), `${day} ${id} ${z.name}`).toBe(true);
      }
    }
    // Stampede Day: a hit on each animal's body, none in the gap under the leaping goat between cow and pony tops.
    const herd = heroShape('stampede')!;
    for (const b of STAMPEDE_HERD) expect(heroTouch('stampede', b.x, (b.y0 + b.y1) / 2), b.kind).toBe(true);
    expect(heroTouch('stampede', 0, herd.top + FLIER_RADIUS + 0.3)).toBe(false);
    expect(heroTouch('stampede', -herd.hw - FLIER_RADIUS - 0.3, 1)).toBe(false);
    // Firework Night: the crate, each rocket, and nothing over the outer rockets' cone tips.
    const fw = heroShape('fireworkNight')!;
    expect(heroTouch('fireworkNight', fw.hw - 0.2, 1)).toBe(true);
    for (const r of FIREWORK_RACK) expect(heroTouch('fireworkNight', r.x * fw.hw, r.top * fw.top - 1.5)).toBe(true);
    expect(heroTouch('fireworkNight', FIREWORK_RACK[0]!.x * fw.hw - 0.5, FIREWORK_RACK[0]!.top * fw.top + FLIER_RADIUS + 0.3)).toBe(false);
    // Spring Day: the pad is wide, the coil under it narrow.
    const sp = heroShape('springDay')!;
    expect(heroTouch('springDay', sp.hw - 0.2, sp.top - 0.5)).toBe(true);
    expect(heroTouch('springDay', sp.hw * 0.62 + FLIER_RADIUS - 0.3, sp.top * 0.5)).toBe(true);
    expect(heroTouch('springDay', sp.hw * 0.62 + FLIER_RADIUS + 0.3, sp.top * 0.5)).toBe(false);
  });
});

describe('reach hero places (HERO_REACH, from REACH_SINCE)', () => {
  it('the first thing low (at most lowTop m up), every thing at most top m up (but on a tall day), Golden still five', () => {
    for (const day of ['2026-12-10', '2026-12-15', '2026-12-20']) {
      for (const id of HERO_REACH.themes) {
        const f = generateField(day, [], id as (typeof THEME_IDS)[number]);
        const list = f.heroes ?? [];
        const hs = heroShape(f.twist)!;
        expect(list.length, `${day} ${id}`).toBe(hs.count);
        const up = list.map((h) => h.y - heightAt(f.terrain, [], h.x));
        expect(up[0]!, `${day} ${id} first`).toBeLessThanOrEqual(HERO_REACH.lowTop + 0.01);
        if (!HERO_REACH.tall.includes(id)) for (const u of up) expect(u, `${day} ${id}`).toBeLessThanOrEqual(HERO_REACH.top + 0.01);
      }
    }
    // A day before REACH_SINCE keeps its high first crown.
    const old = generateField('2026-12-08', [], 'kingsDay');
    expect(old.heroes![0]!.y - heightAt(old.terrain, [], old.heroes![0]!.x)).toBeGreaterThan(HERO_REACH.lowTop);
  });
});

describe('reach2 hero places (HERO_REACH2, from REACH2_SINCE)', () => {
  it('only from REACH2_SINCE, and the reach1 themes keep batch 1', () => {
    for (const id of HERO_REACH2.themes) {
      expect(reachBatch('2026-12-09', id as (typeof THEME_IDS)[number]), id).toBe(0);
      expect(reachBatch('2026-12-10', id as (typeof THEME_IDS)[number]), id).toBe(2);
    }
    for (const id of HERO_REACH.themes) expect(reachBatch('2026-12-20', id as (typeof THEME_IDS)[number]), id).toBe(1);
    expect(reachBatch('2026-12-20', 'lavaDay')).toBe(0);
    // The red dragon's shorter fire ride is still longer than the everyday one.
    expect(HERO_REACH2.redTicks).toBeGreaterThan(SKY_DRAGON.ticks);
  });

  it('the full count; a sky thing first low and every one at most top m up (but on a tall day); a ground thing early', () => {
    for (const day of ['2026-12-16', '2026-12-21', '2026-12-26']) {
      for (const id of HERO_REACH2.themes) {
        const f = generateField(day, [], id as (typeof THEME_IDS)[number]);
        const list = f.heroes ?? [];
        const hs = heroShape(f.twist)!;
        expect(list.length, `${day} ${id}`).toBe(hs.count);
        if (hs.shape === 'column') {
          expect(list[0]!.x, `${day} ${id} first`).toBeLessThanOrEqual(HERO.firstBy);
          continue;
        }
        const up = list.map((h) => h.y - heightAt(f.terrain, [], h.x));
        expect(up[0]!, `${day} ${id} first`).toBeLessThanOrEqual(HERO_REACH.lowTop + 0.01);
        if (!HERO_REACH2.tall.includes(id)) for (const u of up) expect(u, `${day} ${id}`).toBeLessThanOrEqual(HERO_REACH.top + 0.01);
      }
    }
  });
});
