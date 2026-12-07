/**
 * Finds casual throws (scripts/bot.ts playCasual rules) that meet a zone's creature inside its own zone, for captures:
 * prints demo records for src/client/demos.json. Run: npx tsx scripts/find-meets.ts forge,ember,edge
 */
import { CASUAL } from './bot';
import { canPush, createState, simulate, step } from '../src/shared/sim/index';
import type { InputKind, ThrowRecord } from '../src/shared/sim/index';
import { FIELD_LENGTH, generateField } from '../src/shared/sim/field';
import { dayZones } from '../src/shared/sim/zones';
import { DT, MAX_INPUTS, MAX_TICKS } from '../src/shared/sim/tuning';

const want = (process.argv[2] ?? 'forge,ember,edge').split(',');
const out: Record<string, { record: ThrowRecord; x: number; kind: string; tick: number }> = {};
for (let i = 0; i < 60 && Object.keys(out).length < want.length; i++) {
  const day = new Date(Date.UTC(2026, 10, 26 + i)).toISOString().slice(0, 10);
  const zs = dayZones(day, FIELD_LENGTH);
  const todo = want.filter((b) => out[b] === undefined && zs.some((z) => z.id === b));
  if (todo.length === 0) continue;
  const field = generateField(day);
  for (let power = 1000; power >= 850 && todo.some((b) => out[b] === undefined); power -= 25)
    for (let angle = 260; angle <= 500; angle += 20) {
      const rec: ThrowRecord = { day, flier: 'knight', power, angle, inputs: [] };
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
      const r = simulate({ ...rec, inputs }, field);
      for (const e of r.events) {
        if (e.type !== 'creatureRide' && e.type !== 'creature' && e.type !== 'creatureGrab') continue;
        const c = field.creatures?.[e.creature];
        const z = c === undefined ? undefined : zs.find((q) => c.x >= q.startM && c.x < q.endM);
        if (z !== undefined && todo.includes(z.id) && out[z.id] === undefined) out[z.id] = { record: { ...rec, inputs }, x: c!.x, kind: `${c!.kind}/${e.type}`, tick: e.tick };
      }
    }
}
for (const [b, v] of Object.entries(out)) console.log(b, v.kind, v.x, v.record.day, v.record.power, v.record.angle, v.record.inputs.length, 'tick', v.tick);
console.log(JSON.stringify(Object.fromEntries(Object.entries(out).map(([b, v]) => [`meet-${b}`, { record: v.record }]))));
