/**
 * Renders every sound with OfflineAudioContext in headless Chromium and prints a Markdown table:
 * peak (after the limiter), peak without the limiter, length to -60 dBFS, and the share of energy
 * below 60 Hz and above 5 kHz. Also renders ten booms at once. Results go into docs/sound.md.
 * Needs a dev server: npm run dev:local -- --port 5181
 * Run: npx tsx scripts/sfx-measure.ts   (SFX_URL overrides the address)
 */
import { chromium } from 'playwright';

const URL = process.env.SFX_URL ?? 'http://localhost:5181/sfx.html';

interface Row { label: string; peak: number; rawPeak: number; len: number; low: number; high: number }

async function main(): Promise<void> {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  // tsx compiles named inner functions with an __name helper that the page does not have.
  await page.addInitScript('globalThis.__name = (f) => f');
  await page.goto(URL);
  const rows = await page.evaluate(async (): Promise<Row[]> => {
    const path = '/audio/sfx.ts';
    const m = await import(/* @vite-ignore */ path);
    const SR = 44100;
    const START = 0.5;
    type Play = { name: string; opts?: Record<string, number> }[];

    /** RBJ biquad over a mono signal; returns the filtered energy. */
    function bandEnergy(x: Float32Array, type: 'lp' | 'hp', f: number): number {
      const w = (2 * Math.PI * f) / SR;
      const al = Math.sin(w) / (2 * 0.7071);
      const c = Math.cos(w);
      const b0 = type === 'lp' ? (1 - c) / 2 : (1 + c) / 2;
      const b1 = type === 'lp' ? 1 - c : -(1 + c);
      const a0 = 1 + al;
      const [nb0, nb1, nb2, na1, na2] = [b0 / a0, b1 / a0, b0 / a0, (-2 * c) / a0, (1 - al) / a0];
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0, e = 0;
      for (let i = 0; i < x.length; i++) {
        const y = nb0 * (x[i] ?? 0) + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
        x2 = x1; x1 = x[i] ?? 0; y2 = y1; y1 = y;
        e += y * y;
      }
      return e;
    }

    async function render(plays: Play, raw: boolean): Promise<AudioBuffer> {
      // Play at 0.5 s, not at 0: the compressor starts in a reduced-gain state and needs its release time.
      const ctx = new OfflineAudioContext(2, SR * (2 + START), SR);
      const s = m.createSfx({ context: ctx, storage: null, enabled: true, throttle: false, raw });
      s.unlock();
      s.setVolume(1);
      void ctx.suspend(START).then(() => {
        for (const p of plays) s.play(p.name, p.opts);
        void ctx.resume();
      });
      return ctx.startRendering();
    }

    function stats(b: AudioBuffer): { peak: number; len: number; low: number; high: number } {
      const l = b.getChannelData(0);
      const r = b.getChannelData(1);
      const mono = new Float32Array(l.length);
      let peak = 0, last = 0, e = 0;
      for (let i = 0; i < l.length; i++) {
        const a = Math.max(Math.abs(l[i] ?? 0), Math.abs(r[i] ?? 0));
        if (a > peak) peak = a;
        if (a > 0.001) last = i;
        mono[i] = ((l[i] ?? 0) + (r[i] ?? 0)) / 2;
        e += (mono[i] ?? 0) ** 2;
      }
      return { peak, len: last / SR - START, low: bandEnergy(mono, 'lp', 60) / e, high: bandEnergy(mono, 'hp', 5000) / e };
    }

    const cases: [string, Play][] = (m.SFX_NAMES as string[]).map((n) => [n, [{ name: n }]]);
    cases.push(
      ['boom size 0', [{ name: 'boom', opts: { size: 0 } }]],
      ['boom size 2', [{ name: 'boom', opts: { size: 2 } }]],
      ['boom size 2 combo 15', [{ name: 'boom', opts: { size: 2, combo: 15 } }]],
      ['star combo 10', [{ name: 'star', opts: { combo: 10 } }]],
      ['bounce speed 1', [{ name: 'bounce', opts: { speed: 1 } }]],
      ['10 booms at once (size 2)', Array.from({ length: 10 }, () => ({ name: 'boom', opts: { size: 2, combo: 3 } }))],
      ['10 booms at once, gain 1.5', Array.from({ length: 10 }, (_, i) => ({ name: 'boom', opts: { size: i / 5, combo: i + 1, gain: 1.5 } }))],
    );
    const out: Row[] = [];
    for (const [label, plays] of cases) {
      const a = stats(await render(plays, false));
      const b = stats(await render(plays, true));
      out.push({ label, peak: a.peak, rawPeak: b.peak, len: a.len, low: a.low, high: a.high });
    }
    return out;
  });
  await browser.close();

  const pct = (v: number): string => `${(v * 100).toFixed(1)}%`;
  console.log('| Sound | Peak | Peak, no limiter | Length (s) | Energy < 60 Hz | Energy > 5 kHz |');
  console.log('|---|---|---|---|---|---|');
  for (const r of rows) {
    console.log(`| ${r.label} | ${r.peak.toFixed(3)} | ${r.rawPeak.toFixed(3)} | ${r.len.toFixed(3)} | ${pct(r.low)} | ${pct(r.high)} |`);
  }
  const bad = rows.filter((r) => r.peak < 0.01 || r.peak >= 0.98);
  if (bad.length) {
    console.error('FAIL:', bad.map((r) => r.label).join(', '));
    process.exitCode = 1;
  }
}

void main();
