/* global window, document -- these callbacks run inside the browser page. */
/**
 * Keyboard check in full Chromium: on twist days, Space starts the game from the start screen, and 2 s later, while
 * the twist rule shows, one Space must lock the angle. Runs keyboard only, and after a mouse click left focus on a
 * HUD button (sound) or on the twist chip, each with full and with reduced motion. The start press must only start
 * (the aim still sweeps after it). Exits 1 when a lock press is lost or the start press also locks.
 *
 * Then the whole aim on the keyboard with real timings (the swallowed-press report, 2026-11-16): Space on the start
 * screen, Space 2.0 to 2.3 s later to lock, Space 1.6 s later to strike; the throw must leave (fire or flight). Each
 * day and timing runs at full speed and with the CPU slowed 60 times after load (a loaded device: there the strike
 * press came before any frame had ended the lock, and the throw sat in power). KEYS_LOOPS repeats it (default 1).
 * Needs a dev server: npm run dev:local -- --port 5217.   Run: npx tsx scripts/keys-check.ts
 */
import { chromium } from 'playwright';

const BASE = process.env.KEYS_URL ?? 'http://localhost:5217/game.html';
const DAYS = ['2026-11-26', '2026-11-27'];
/** The full-aim sequence: these days, these lock gaps after the start (ms), at these CPU slowdowns. */
const SEQ_DAYS = ['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-12-02'];
const SEQ_GAPS = [2000, 2150, 2300];
const SEQ_CPU = [1, 60];
const LOOPS = Math.max(1, Number(process.env.KEYS_LOOPS ?? 1) || 1);
/** A click before the start (it leaves focus on that HUD button), or on the twist chip after the start; null: keyboard only. */
const CLICKS: ({ sel: string; after: boolean } | null)[] = [
  null,
  { sel: 'button.sound', after: false },
  { sel: '.twist-tag', after: true },
];
/** Each case runs with full motion and with reduced motion (there the aim is live at once after the start). */
const MOTION = ['no-preference', 'reduce'] as const;

async function main(): Promise<void> {
  const browser = await chromium.launch({
    channel: 'chromium',
    args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
  });
  let failed = 0;
  for (const day of DAYS)
    for (const motion of MOTION)
      for (const click of CLICKS) {
        const page = await (
          await browser.newContext({
            viewport: { width: 1280, height: 800 },
            reducedMotion: motion,
          })
        ).newPage();
        await page.goto(`${BASE}?day=${day}`);
        await page.waitForFunction('window.__moe !== undefined', undefined, {
          timeout: 60000,
        });
        await page.waitForSelector('.st-holding', { timeout: 60000 });
        await page.waitForTimeout(800);
        if (click !== null && !click.after) await page.click(click.sel);
        const held = await page.evaluate(
          () => document.querySelector('.st-holding') !== null
        );
        await page.keyboard.press('Space');
        await page.waitForTimeout(150);
        // The start press only starts: the aim still sweeps.
        const started = await page.evaluate(() =>
          (window as unknown as { __moe: { phase(): string } }).__moe.phase()
        );
        await page.waitForTimeout(click?.after === true ? 1050 : 1850);
        if (click !== null && click.after) {
          await page.click(click.sel);
          await page.waitForTimeout(800);
        }
        const rule = await page.evaluate(
          () =>
            document
              .querySelector('.twist-tag')
              ?.classList.contains('twist-open') === true
        );
        const before = await page.evaluate(() =>
          (window as unknown as { __moe: { phase(): string } }).__moe.phase()
        );
        await page.keyboard.press('Space');
        await page.waitForTimeout(250);
        const after = await page.evaluate(() =>
          (window as unknown as { __moe: { phase(): string } }).__moe.phase()
        );
        const ok =
          held &&
          started === 'angle' &&
          before === 'angle' &&
          after !== 'angle';
        if (!ok) failed++;
        console.log(
          `${ok ? 'ok  ' : 'FAIL'} ${day} ${motion === 'reduce' ? 'reduced motion, ' : ''}${click === null ? 'keyboard only' : `click ${click.sel}`}: start screen up ${held}, after start ${started}, rule showing ${rule}, ${before} -> ${after}`
        );
        await page.context().close();
      }
  failed += await fullAim(browser);
  await browser.close();
  process.exit(failed > 0 ? 1 : 0);
}

type Phase = { __moe: { phase(): string } };

/** The full aim on the keyboard with real timings; returns the number of failed runs. */
async function fullAim(browser: Awaited<ReturnType<typeof chromium.launch>>): Promise<number> {
  let failed = 0;
  let runs = 0;
  for (let loop = 0; loop < LOOPS; loop++)
    for (const day of SEQ_DAYS)
      for (const cpu of SEQ_CPU)
        for (const gap of SEQ_GAPS) {
          const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
          const page = await ctx.newPage();
          await page.goto(`${BASE}?day=${day}&creature=cow`);
          await page.waitForFunction('window.__moe !== undefined', undefined, { timeout: 60000 });
          await page.waitForSelector('.st-holding', { timeout: 60000 });
          if (cpu > 1) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: cpu });
          const phase = (): Promise<string> => page.evaluate(() => (window as unknown as Phase).__moe.phase());
          await page.keyboard.press('Space');
          await page.waitForTimeout(gap);
          await page.keyboard.press('Space');
          await page.waitForTimeout(1600);
          await page.keyboard.press('Space');
          await page.waitForTimeout(400);
          const end = await phase();
          const ok = end === 'fire' || end === 'flight';
          runs++;
          if (!ok) failed++;
          console.log(`${ok ? 'ok  ' : 'FAIL'} full aim ${day} lock +${gap} ms, strike +1600 ms, cpu x${cpu}: ends in ${end}`);
          await ctx.close();
        }
  console.log(`full aim: ${failed} of ${runs} failed`);
  return failed;
}

void main();
