/**
 * Finds natural casual throws (scripts/bot.ts playCasual rules) on real days for the zones6 captures: per new biome
 * (reef, forge, banquet, temple) one throw that meets its creature, one that blasts its special bomb, and one that
 * meets its element, each inside that biome's own zone. Prints demo records for src/client/demos.json and the ticks.
 * Days from ZONES6_SINCE (2026-11-28). Run: npx tsx scripts/zones6-find.ts [days]
 */
import { CASUAL } from './bot';
import { canPush, createState, simulate, step } from '../src/shared/sim/index';
import type { InputKind, ThrowRecord } from '../src/shared/sim/index';
import { FIELD_LENGTH, generateField } from '../src/shared/sim/field';
import { dayZones } from '../src/shared/sim/zones';
import { DT, MAX_INPUTS, MAX_TICKS } from '../src/shared/sim/tuning';

const BIOMES = { reef: { bomb: 'puffer', element: null }, forge: { bomb: 'cog', element: 'piston' }, banquet: { bomb: 'pudding', element: 'spoon' }, temple: { bomb: 'coconut', element: 'idol' } } as const;
type Hit = { record: ThrowRecord; x: number; what: string; tick: number; type: string };
const out: Record<string, Hit> = {};
const wanted = Object.entries(BIOMES).flatMap(([b, s]) => [`${b}-creature`, `${b}-bomb`, ...(s.element ? [`${b}-element`] : [])]);
const days = Number(process.argv[2] ?? 40);
function casual(rec: ThrowRecord, field: ReturnType<typeof generateField>): ThrowRecord {
  const s = createState(rec, field);
  const inputs: { tick: number; kind: InputKind }[] = [];
  let last = -1e9;
  const gap = Math.round(CASUAL.gap / DT);
  while (!s.atRest) {
    let input: InputKind | null = null;
    const t = s.tick * DT;
    if (inputs.length < MAX_INPUTS && s.tick + 1 < MAX_TICKS && s.tick - last >= gap && canPush(s)) {
      if (t >= 0.6 && t < CASUAL.early && !s.grounded) input = 'flap';
      else if (t >= CASUAL.early && s.grounded && Math.hypot(s.vx, s.vy) < CASUAL.saveSpeed) input = 'flap';
    }
    if (input !== null) inputs.push({ tick: s.tick + 1, kind: input });
    const before = s.events.length;
    step(s, { input });
    if (input !== null) {
      if (s.events.slice(before).some((e) => e.type === 'tap')) last = s.tick;
      else inputs.pop();
    }
  }
  return { ...rec, inputs };
}
for (let i = 0; i < days && Object.keys(out).length < wanted.length; i++) {
  const day = new Date(Date.UTC(2026, 10, 28 + i)).toISOString().slice(0, 10);
  const zs = dayZones(day, FIELD_LENGTH).filter((z) => z.startM < 2800);
  const here = zs.filter((z) => z.id in BIOMES);
  if (here.length === 0) continue;
  const field = generateField(day);
  for (let power = 1000; power >= 850; power -= 25)
    for (let angle = 260; angle <= 500; angle += 20) {
      const rec = casual({ day, flier: 'knight', power, angle, inputs: [] }, field);
      const r = simulate(rec, field);
      for (const e of r.events) {
        let x: number | undefined;
        let key: string | undefined;
        let what: string;
        if (e.type === 'creatureRide' || e.type === 'creature' || e.type === 'creatureGrab') {
          const c = field.creatures?.[e.creature];
          if (c === undefined) continue;
          const z = here.find((q) => c.x >= q.startM && c.x < q.endM);
          if (z === undefined) continue;
          x = c.x; key = `${z.id}-creature`; what = `${c.kind}/${e.type}`;
        } else if ('object' in e) {
          const o = field.objects[e.object];
          if (o === undefined) continue;
          const z = here.find((q) => o.x >= q.startM && o.x < q.endM);
          if (z === undefined) continue;
          const s = BIOMES[z.id as keyof typeof BIOMES];
          if (o.kind === s.bomb && e.type === 'blast') { key = `${z.id}-bomb`; }
          else if (s.element !== null && o.kind === s.element && e.type === s.element) { key = `${z.id}-element`; }
          else continue;
          x = o.x; what = `${o.kind}/${e.type}`;
        } else continue;
        if (key !== undefined && out[key] === undefined) out[key] = { record: rec, x: x!, what, tick: e.tick, type: e.type };
      }
    }
}
for (const k of wanted) { const v = out[k]; console.log(k, v ? `${v.what} x=${v.x.toFixed(0)} ${v.record.day} p${v.record.power} a${v.record.angle} taps ${v.record.inputs.length} tick ${v.tick}` : 'NOT MET'); }
console.log(JSON.stringify(Object.fromEntries(Object.entries(out).map(([k, v]) => [`z6-${k}`, { record: v.record, tick: v.tick, type: v.type }]))));
