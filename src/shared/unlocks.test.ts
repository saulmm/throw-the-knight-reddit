import { describe, expect, it } from 'vitest';
import {
  SLOTS,
  buy,
  canBuy,
  catalogue,
  chestFor,
  chestPool,
  chestWeights,
  cosmetic,
  defaultLoadout,
  emptyProgress,
  evaluateUnlocks,
  ownedItems,
  recordDay,
  recordThrow,
  validateLoadout,
  type Progress,
  type ThrowFacts,
} from './unlocks';

const fs = (await import('node:fs' as string)) as { readFileSync(path: URL, enc: 'utf8'): string; existsSync(path: URL): boolean };
const asset = (name: string): URL => new URL(`../../assets/sprites/gba/${name}`, import.meta.url);
type Sheet = { frames: Record<string, unknown>; anims: Record<string, { frames: string[] }>; points: Record<string, unknown> };
const sheet = (name: string): Sheet => JSON.parse(fs.readFileSync(asset(name), 'utf8')) as Sheet;

const fact = (over: Partial<ThrowFacts> = {}): ThrowFacts => ({ distance: 300, zone: 1, stars: 15, bestCombo: 2, slams: 0, rockets: 0, golden: false, perfect: false, gapToBomb: null, ...over });

describe('catalogue', () => {
  const items = catalogue();

  it('has unique ids, 45 to 60 items, and one default per slot', () => {
    expect(new Set(items.map((c) => c.id)).size).toBe(items.length);
    expect(items.length).toBeGreaterThanOrEqual(45);
    expect(items.length).toBeLessThanOrEqual(60);
    for (const slot of SLOTS) expect(items.filter((c) => c.slot === slot && c.unlock.kind === 'default')).toHaveLength(1);
  });

  it('gives every item a short name, an id prefixed by its slot, and a cost only when it is for sale', () => {
    for (const c of items) {
      expect(c.name.split(' ').length, c.id).toBeLessThanOrEqual(2);
      expect(c.id.startsWith(`${c.slot}-`), c.id).toBe(true);
      expect(c.cost !== undefined, c.id).toBe(c.unlock.kind === 'buy');
      if (c.cost !== undefined) expect(c.cost).toBeGreaterThan(0);
      if (c.unlock.kind === 'secret') expect(c.unlock.hint.length).toBeGreaterThan(0);
    }
  });
});

describe('art for every item', () => {
  const knight = sheet('knight-balanced.json');
  const knightFrames = Object.entries(knight.anims).flatMap(([name, a]) => a.frames.map((_, i) => `${name}-${i}`));
  const armours = catalogue().filter((c) => c.slot === 'armour');

  it('has every knight frame for each helmet, plume, cape, and armour', () => {
    const helmet = sheet('cosmetics/knight-helmet.json');
    const tinted = helmet.points.tinted as string[];
    const plume = sheet('cosmetics/knight-plume.json');
    const cape = sheet('cosmetics/knight-cape.json');
    const armour = sheet('cosmetics/knight-armour.json');
    expect(knightFrames.length).toBeGreaterThan(30);
    for (const c of catalogue()) {
      const keys: [Sheet, string][] =
        c.slot === 'helmet'
          ? tinted.includes(c.id)
            ? armours.map((a) => [helmet, `${c.id}@${a.id}`])
            : [[helmet, c.id]]
          : c.slot === 'plume'
            ? [[plume, c.id]]
            : c.slot === 'cape'
              ? [[cape, c.id]]
              : c.slot === 'armour'
                ? [
                    [armour, `${c.id}/body`],
                    [armour, `${c.id}/hands`],
                  ]
                : [];
      for (const [s, key] of keys) for (const f of knightFrames) expect(s.frames[`${key}/${f}`], `${key}/${f}`).toBeDefined();
      if (c.slot === 'helmet') expect(Object.keys((helmet.points.plumeOffset as Record<string, Record<string, unknown>>)[c.id] ?? {})).toHaveLength(knightFrames.length);
    }
    for (const f of knightFrames) expect(armour.frames[`shadow/${f}`]).toBeDefined();
  });

  it('has a trail animation, a flag animation, and full catapult and commander sheets', () => {
    const trails = sheet('cosmetics/trails.json');
    const flags = sheet('cosmetics/flags.json');
    const launcher = sheet('launcher.json');
    const monk = sheet('monk.json');
    for (const c of catalogue()) {
      if (c.slot === 'trail') expect(trails.anims[c.id]?.frames.length, c.id).toBeGreaterThan(1);
      if (c.slot === 'flag') expect(flags.anims[c.id]?.frames.length, c.id).toBeGreaterThan(1);
      const base = c.slot === 'catapult' ? launcher : c.slot === 'commander' ? monk : null;
      if (base === null) continue;
      expect(fs.existsSync(asset(`cosmetics/${c.id}.png`)), c.id).toBe(true);
      const s = sheet(`cosmetics/${c.id}.json`);
      for (const key of Object.keys(base.frames)) expect(s.frames[key], `${c.id}/${key}`).toBeDefined();
    }
  });
});

describe('progress and evaluateUnlocks', () => {
  it('a new player owns exactly the defaults, and the default loadout is valid', () => {
    const owned = evaluateUnlocks(emptyProgress());
    expect(owned).toEqual(Object.values(defaultLoadout()).sort((a, b) => catalogue().findIndex((c) => c.id === a) - catalogue().findIndex((c) => c.id === b)));
    expect(validateLoadout(defaultLoadout(), owned)).toEqual({ ok: true });
  });

  it('unlocks each threshold at its value and not one below', () => {
    const cases: [Partial<Progress>, string][] = [
      [{ bestZone: 1 }, 'helmet-pot'],
      [{ bestZone: 4 }, 'helmet-fishbowl'],
      [{ bestZone: 7 }, 'flag-gold'],
      [{ bestCombo: 3 }, 'trail-sparks'],
      [{ bestCombo: 5 }, 'helmet-horned'],
      [{ bestCombo: 8 }, 'trail-rainbow'],
      [{ bestStreak: 3 }, 'plume-daisy'],
      [{ bestStreak: 30 }, 'helmet-crown'],
      [{ slams: 10 }, 'trail-soot'],
      [{ slams: 200 }, 'armour-coal'],
      [{ rockets: 1 }, 'plume-propeller'],
      [{ perfects: 2 }, 'cape-towel'],
      [{ goldens: 1 }, 'armour-gold'],
      [{ closeStops: 1 }, 'flag-sock'],
      [{ distanceTotal: 66_666 }, 'cape-bat'],
      [{ distanceTotal: 500_000 }, 'helmet-winged'],
      [{ throws: 500 }, 'catapult-wreck'],
      [{ daysPlayed: 10 }, 'trail-hearts'],
      [{ throws: 100 }, 'commander-bandage'],
    ];
    for (const [p, id] of cases) {
      const [[stat, value]] = Object.entries(p) as [[keyof Progress, number]];
      expect(evaluateUnlocks({ ...emptyProgress(), [stat]: value }), id).toContain(id);
      expect(evaluateUnlocks({ ...emptyProgress(), [stat]: value - 1 }), id).not.toContain(id);
    }
  });

  it('the shortest-throw secret needs a real short throw', () => {
    expect(evaluateUnlocks(emptyProgress())).not.toContain('flag-white');
    expect(evaluateUnlocks({ ...emptyProgress(), shortestThrow: 15 })).toContain('flag-white');
    expect(evaluateUnlocks({ ...emptyProgress(), shortestThrow: 15.1 })).not.toContain('flag-white');
  });

  it('never unlocks buy or chest items from progress', () => {
    const maxed: Progress = { starsCollected: 1e9, throws: 1e9, daysPlayed: 1e9, bestStreak: 1e9, bestZone: 7, bestCombo: 1e9, distanceTotal: 1e9, slams: 1e9, rockets: 1e9, perfects: 1e9, goldens: 1e9, closeStops: 1e9, shortestThrow: 0 };
    const got = evaluateUnlocks(maxed);
    for (const id of got) expect(['default', 'milestone', 'secret']).toContain(cosmetic(id)?.unlock.kind);
    expect(got.length).toBe(catalogue().filter((c) => c.unlock.kind !== 'buy' && c.unlock.kind !== 'chest').length);
  });

  it('recordThrow and recordDay keep totals and bests', () => {
    let p = emptyProgress();
    p = recordThrow(p, fact({ distance: 420, zone: 3, stars: 18, bestCombo: 4, slams: 2, gapToBomb: 0.8 }));
    p = recordThrow(p, fact({ distance: 12, zone: 0, stars: 0, bestCombo: 1, perfect: true, gapToBomb: 1.5 }));
    p = recordDay(p, 2);
    expect(p).toMatchObject({ starsCollected: 18, throws: 2, bestZone: 3, bestCombo: 4, distanceTotal: 432, slams: 2, perfects: 1, closeStops: 1, shortestThrow: 12, daysPlayed: 1, bestStreak: 2 });
  });
});

describe('wallet', () => {
  const bucket = cosmetic('helmet-bucket');
  const pot = cosmetic('helmet-pot');
  it('buys only for-sale items the player can afford and does not own', () => {
    if (bucket === undefined || pot === undefined) throw new Error('catalogue changed');
    expect(canBuy({ stars: 209 }, bucket)).toBe(false);
    expect(canBuy({ stars: 210 }, bucket)).toBe(true);
    expect(canBuy({ stars: 210 }, bucket, ['helmet-bucket'])).toBe(false);
    expect(canBuy({ stars: 1e6 }, pot)).toBe(false);
    expect(buy({ stars: 250 }, bucket)).toEqual({ stars: 40 });
    expect(buy({ stars: 10 }, bucket)).toBeNull();
  });
});

describe('chestFor', () => {
  const defaults = evaluateUnlocks(emptyProgress());

  it('is deterministic for a user and a day', () => {
    expect(chestFor('t2_abc', '2026-11-20', defaults, 5)).toBe(chestFor('t2_abc', '2026-11-20', defaults, 5));
    const days = Array.from({ length: 20 }, (_, i) => chestFor('t2_abc', `2026-12-${String(i + 1).padStart(2, '0')}`, defaults));
    expect(new Set(days).size).toBeGreaterThan(5);
  });

  it('never returns an owned item, and returns null when the pool is owned', () => {
    let owned = [...defaults];
    for (let d = 1; d <= 40; d++) {
      const got = chestFor('t2_xyz', `2027-01-${String((d % 28) + 1).padStart(2, '0')}`, owned, d);
      if (got === null) break;
      expect(owned).not.toContain(got);
      expect(['buy', 'chest']).toContain(cosmetic(got)?.unlock.kind);
      owned = [...owned, got];
    }
    const all = [...defaults, ...chestPool().map((c) => c.id)];
    expect(chestFor('t2_xyz', '2027-02-01', all, 10)).toBeNull();
  });

  it('a longer streak gives rarer items more often', () => {
    expect(chestWeights(30).legendary).toBeGreaterThan(chestWeights(0).legendary);
    expect(chestWeights(100)).toEqual(chestWeights(30));
    const rare = (streak: number): number =>
      Array.from({ length: 300 }, (_, i) => cosmetic(chestFor(`u${i}`, '2026-11-20', defaults, streak) ?? '')?.rarity).filter((r) => r === 'epic' || r === 'legendary').length;
    expect(rare(30)).toBeGreaterThan(rare(0));
  });
});

describe('validateLoadout', () => {
  const owned = evaluateUnlocks(emptyProgress());
  it('rejects items not owned, unknown items, items in the wrong slot, and missing slots', () => {
    expect(validateLoadout({ ...defaultLoadout(), helmet: 'helmet-crown' }, owned)).toEqual({ ok: false, errors: ['helmet: helmet-crown is not owned'] });
    expect(validateLoadout({ ...defaultLoadout(), helmet: 'helmet-crown' }, [...owned, 'helmet-crown'])).toEqual({ ok: true });
    expect(validateLoadout({ ...defaultLoadout(), plume: 'helmet-tin' }, owned).ok).toBe(false);
    expect(validateLoadout({ ...defaultLoadout(), cape: 'cape-nope' }, owned).ok).toBe(false);
    const { trail: _t, ...noTrail } = defaultLoadout();
    void _t;
    expect(validateLoadout(noTrail, owned)).toEqual({ ok: false, errors: ['trail: missing'] });
    expect(validateLoadout({ ...defaultLoadout(), hat: 'x' }, owned).ok).toBe(false);
  });
});

/**
 * The balance model of docs/cosmetics.md: a casual and a keen player, day
 * by day. Each day the player earns stars, may reach new milestones, opens
 * the chest on crown days, then buys the cheapest items it can afford.
 */
type Model = {
  starsPerDay: number;
  throwsPerDay: number;
  metresPerThrow: number;
  zoneByDay: [number, number][];
  comboByDay: [number, number][];
  slamsPerDay: number;
  rocketDay: number;
  perfectDay: number;
  goldenDay: number;
  closeStopDay: number;
  crownEvery: number;
};

const CASUAL: Model = { starsPerDay: 168, throwsPerDay: 4, metresPerThrow: 450, zoneByDay: [[1, 3], [2, 4], [4, 5], [10, 6]], comboByDay: [[1, 3], [3, 5]], slamsPerDay: 1, rocketDay: 5, perfectDay: 2, goldenDay: 99, closeStopDay: 9, crownEvery: 3 };
const KEEN: Model = { starsPerDay: 805, throwsPerDay: 13, metresPerThrow: 800, zoneByDay: [[1, 5], [2, 6], [6, 7]], comboByDay: [[1, 5], [2, 8], [6, 10]], slamsPerDay: 4, rocketDay: 1, perfectDay: 1, goldenDay: 8, closeStopDay: 3, crownEvery: 1.5 };

function simulate(m: Model, days: number): { newByDay: number[]; owned: string[]; stars: number } {
  let wallet = { stars: 0 };
  let bought: string[] = [];
  let owned = evaluateUnlocks(emptyProgress());
  const newByDay: number[] = [];
  const at = (table: [number, number][], d: number): number => table.filter(([day]) => day <= d).reduce((a, [, v]) => Math.max(a, v), 0);
  for (let d = 1; d <= days; d++) {
    const before = owned.length;
    wallet = { stars: wallet.stars + m.starsPerDay };
    const p: Progress = {
      ...emptyProgress(),
      starsCollected: m.starsPerDay * d,
      throws: m.throwsPerDay * d,
      daysPlayed: d,
      bestStreak: d,
      bestZone: at(m.zoneByDay, d),
      bestCombo: at(m.comboByDay, d),
      distanceTotal: m.metresPerThrow * m.throwsPerDay * d,
      slams: m.slamsPerDay * d,
      rockets: d >= m.rocketDay ? 1 : 0,
      perfects: d >= m.perfectDay ? 2 : 0,
      goldens: d >= m.goldenDay ? 1 : 0,
      closeStops: d >= m.closeStopDay ? 1 : 0,
      shortestThrow: 200,
    };
    owned = ownedItems(p, bought);
    if (Math.floor(d / m.crownEvery) > Math.floor((d - 1) / m.crownEvery)) {
      const won = chestFor('model', `2026-12-${String(((d - 1) % 28) + 1).padStart(2, '0')}`, owned, d);
      if (won !== null) bought = [...bought, won];
    }
    owned = ownedItems(p, bought);
    for (;;) {
      const next = catalogue()
        .filter((c) => canBuy(wallet, c, owned))
        .sort((a, b) => (a.cost ?? 0) - (b.cost ?? 0))[0];
      if (next === undefined) break;
      wallet = buy(wallet, next, owned) ?? wallet;
      bought = [...bought, next.id];
      owned = ownedItems(p, bought);
    }
    newByDay.push(owned.length - before);
  }
  return { newByDay, owned, stars: wallet.stars };
}

describe('rides, PERFECTs, and prices after the boosters', () => {
  it('counts a cannon or pad ride where it counted rockets, and falls back to rockets on old facts', () => {
    const ride = recordThrow(emptyProgress(), fact({ rockets: 0, rides: 1 }));
    expect(evaluateUnlocks(ride)).toContain('plume-propeller');
    const old = recordThrow(emptyProgress(), fact({ rockets: 1 }));
    expect(old.rockets).toBe(1);
  });

  it('asks for two PERFECT launches for the Beach Towel', () => {
    const one = recordThrow(emptyProgress(), fact({ perfect: true }));
    expect(evaluateUnlocks(one)).not.toContain('cape-towel');
    expect(evaluateUnlocks(recordThrow(one, fact({ perfect: true })))).toContain('cape-towel');
  });

  it('prices items for about 3.5 times the stars per throw', () => {
    expect(cosmetic('helmet-bucket')?.cost).toBe(210);
    expect(cosmetic('catapult-spoon')?.cost).toBe(17_500);
  });
});

describe('balance', () => {
  it('a casual player unlocks something on most of the first 14 days', () => {
    const { newByDay } = simulate(CASUAL, 14);
    expect(newByDay.filter((n) => n > 0).length).toBeGreaterThanOrEqual(10);
  });

  it('a keen player still has goals after 30 days', () => {
    const { owned } = simulate(KEEN, 30);
    expect(catalogue().length - owned.length).toBeGreaterThanOrEqual(4);
  });
});
