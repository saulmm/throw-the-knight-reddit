/**
 * Renders each zone theme offline (OfflineAudioContext, 44.1 kHz) in headless Chromium through the real
 * Sfx engine's music input, and prints its peak, its RMS, and both in dB under a boom's peak rendered the
 * same way. Also renders the fun noises like scripts/sfx-measure.ts. Results go into docs/sound.md.
 * Needs a dev server: npm run dev:local -- --port 5223
 * Run: npx tsx scripts/music-measure.ts   (SFX_URL overrides the address)
 */
import { chromium } from 'playwright';

const URL = process.env.SFX_URL ?? 'http://localhost:5223/sfx.html';

interface Row { label: string; peak: number; rms: number; notes: number; len: number }

async function main(): Promise<void> {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.addInitScript('globalThis.__name = (f) => f');
  await page.goto(URL);
  const rows = await page.evaluate(async (): Promise<Row[]> => {
    const sfxMod = await import(/* @vite-ignore */ `${'/audio/sfx.ts'}`);
    const musicMod = await import(/* @vite-ignore */ `${'/audio/music.ts'}`);
    const themesMod = await import(/* @vite-ignore */ `${'/audio/themes.ts'}`);
    const SR = 44100;
    const START = 0.5;

    function stats(b: AudioBuffer, from = 0): { peak: number; rms: number; len: number } {
      const l = b.getChannelData(0);
      const r = b.getChannelData(1);
      let peak = 0, e = 0, n = 0, last = 0;
      for (let i = Math.floor(from * SR); i < l.length; i++) {
        const a = Math.max(Math.abs(l[i] ?? 0), Math.abs(r[i] ?? 0));
        if (a > peak) peak = a;
        if (a > 0.001) last = i;
        e += ((l[i] ?? 0) ** 2 + (r[i] ?? 0) ** 2) / 2;
        n++;
      }
      return { peak, rms: Math.sqrt(e / Math.max(1, n)), len: last / SR - START };
    }

    async function shot(name: string, opts?: Record<string, number>): Promise<{ peak: number; rms: number; len: number }> {
      const ctx = new OfflineAudioContext(2, SR * (1.5 + START), SR);
      const s = sfxMod.createSfx({ context: ctx, storage: null, enabled: true, throttle: false });
      s.unlock();
      s.setVolume(1);
      void ctx.suspend(START).then(() => {
        s.play(name, opts);
        void ctx.resume();
      });
      return stats(await ctx.startRendering());
    }

    async function theme(id: string, seconds: number, spark: boolean): Promise<Row> {
      const ctx = new OfflineAudioContext(2, Math.ceil(SR * seconds), SR);
      const s = sfxMod.createSfx({ context: ctx, storage: null, enabled: true, throttle: false });
      s.unlock();
      s.setVolume(1);
      const a = s.audio();
      const m = musicMod.renderTheme(ctx, a.music, id, seconds - 0.3, { spark });
      const b = await ctx.startRendering();
      // Skip the first-start fade-in.
      const st = stats(b, 1.5);
      return { label: spark ? `${id} + bright layer` : id, peak: st.peak, rms: st.rms, notes: m.stats().notes, len: seconds };
    }

    const out: Row[] = [];
    const boom = await shot('boom');
    out.push({ label: 'boom (reference)', peak: boom.peak, rms: boom.rms, notes: 0, len: boom.len });
    for (const t of themesMod.THEMES as { id: string }[]) {
      // One full loop and a bit: 8 bars of 4/4 at 112 bpm are 17.1 s.
      out.push(await theme(t.id, 20, false));
    }
    out.push(await theme('coast', 20, true));
    for (const n of ['boing', 'oof', 'wheee', 'hup', 'fuse', 'chirp', 'ooh', 'whoosh']) {
      const r = await shot(n);
      out.push({ label: n, peak: r.peak, rms: r.rms, notes: 0, len: r.len });
    }
    const hi = await shot('boing', { speed: 1 });
    out.push({ label: 'boing speed 1', peak: hi.peak, rms: hi.rms, notes: 0, len: hi.len });
    return out;
  });
  await browser.close();

  const ref = rows[0]?.peak ?? 1;
  const db = (v: number): string => (v > 0 ? (20 * Math.log10(v / ref)).toFixed(1) : '-inf');
  console.log('| Sound | Peak | RMS | Peak vs boom peak (dB) | RMS vs boom peak (dB) | Notes / s | Length (s) |');
  console.log('|---|---|---|---|---|---|---|');
  for (const r of rows) {
    const nps = r.notes > 0 ? (r.notes / r.len).toFixed(1) : '';
    console.log(`| ${r.label} | ${r.peak.toFixed(3)} | ${r.rms.toFixed(4)} | ${db(r.peak)} | ${db(r.rms)} | ${nps} | ${r.len.toFixed(2)} |`);
  }
}

void main();
