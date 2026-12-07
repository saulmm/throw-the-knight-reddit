/** Finds a long active-bot throw on 2026-12-25 (reef, forge, banquet) for the perf far scenario. Run: npx tsx scripts/zones6-far.ts */
import { BOOST_BOT, playBot } from './bot';
import { generateField } from '../src/shared/sim/field';
import { simulate } from '../src/shared/sim/index';
import type { ThrowRecord } from '../src/shared/sim/index';
const day = process.argv[2] ?? '2026-12-25';
const field = generateField(day);
let best: { d: number; rec: unknown } = { d: 0, rec: null };
for (let power = 1000; power >= 850; power -= 25)
  for (let angle = 260; angle <= 520; angle += 20) {
    const r = playBot({ day, flier: 'knight', power, angle, inputs: [] }, field, BOOST_BOT);
    if (r.distance <= best.d || r.distance >= 2700) continue;
    // The bot's taps, rebuilt from its tap events; kept only when the replay matches.
    const rec: ThrowRecord = { day, flier: 'knight', power, angle, inputs: r.events.filter((e) => e.type === 'tap').map((e) => ({ tick: e.tick, kind: 'flap' as const })) };
    if (rec.inputs.length <= 160 && simulate(rec, field).distance === r.distance) best = { d: r.distance, rec };
  }
console.log(best.d, JSON.stringify(best.rec));
