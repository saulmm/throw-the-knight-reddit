/* global window, document -- these callbacks run inside the browser page. */
/**
 * Keyboard play on desktop in full Chromium (1280x800, 1440x900): Space starts, Space locks the angle, Enter strikes;
 * in flight Space, Up or W BOOST. Checks the launch guard (BOOST_LIVE: a key before 0.6 s is dropped and the button
 * fills) and the rearm gap (BOOST_REARM: a key 0.15 s after a spent boost is dropped, one 0.45 s after spends), with
 * crops of the BOOST button at each moment. Then it presses Space at each TAP!/SAVE! prompt and captures the ending,
 * the end card, and the Space key on Throw again.
 * Needs a dev server: npm run dev:local -- --port 5231 --strictPort.   Run: npx tsx scripts/keys-desk.ts
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { chromium, type Browser, type Page } from 'playwright';

const BASE = process.env.KD_URL ?? 'http://localhost:5231';
const OUT = `${process.env.KD_OUT ?? `${homedir()}/Desktop/ThrowTheKnight-assets/desk`}/keys`;
const SIZES: [number, number][] = [[1280, 800], [1440, 900]];
const DAY = '2026-11-28';
const ev = <T>(page: Page, f: string): Promise<T> => page.evaluate(f) as Promise<T>;
type Shot = { file: string; label: string };

async function crop(page: Page, shots: Shot[], tag: string, label: string): Promise<void> {
  const r = await ev<{ x: number; y: number; width: number; height: number } | null>(page, "(() => { const b = document.querySelector('#hud .push-meter'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: Math.max(0, r.left - 20), y: Math.max(0, r.top - 30), width: r.width + 40, height: r.height + 40 }; })()");
  const file = `${OUT}/${tag}-${String(shots.length).padStart(2, '0')}-${label}.png`;
  await page.screenshot(r === null ? { path: file } : { path: file, clip: r });
  shots.push({ file, label });
}
async function full(page: Page, shots: Shot[], tag: string, label: string): Promise<void> {
  const file = `${OUT}/${tag}-${String(shots.length).padStart(2, '0')}-${label}.png`;
  await page.screenshot({ path: file });
  shots.push({ file, label });
}

async function one(browser: Browser, W: number, H: number, log: string[]): Promise<Shot[]> {
  const tag = `${W}x${H}`;
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(`localStorage.setItem('moe:tutorial', 'done'); localStorage.setItem('moe:throws', '20');`);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${BASE}/game.html?day=${DAY}`);
  await page.waitForFunction('window.__moe !== undefined && window.__finale !== undefined', undefined, { timeout: 60000 });
  await page.waitForSelector('.st-holding', { timeout: 60000 });
  await page.waitForTimeout(800);
  const shots: Shot[] = [];
  // A throw that ends near a bomb, so the ending asks for a tap.
  const near = await ev<{ power: number; angle: number } | undefined>(page, "window.__finale.find('near', 1, 0)[0]");
  await page.keyboard.press('Space');
  await page.waitForFunction("window.__moe.phase() === 'angle'", undefined, { timeout: 10000 });
  await ev(page, `window.__moe.setInput(${JSON.stringify(near ?? { power: 800, angle: 420 })})`);
  await page.waitForTimeout(1400);
  await page.keyboard.press('Space');
  await page.waitForTimeout(1200);
  const ph1 = await ev<string>(page, 'window.__moe.phase()');
  await page.keyboard.press('Enter');
  await page.waitForFunction("window.__moe.phase() === 'flight'", undefined, { timeout: 10000 });
  const t0 = Date.now();
  const ch = (): Promise<number> => ev<number>(page, 'window.__moe.charges()');
  const at = async (ms: number): Promise<void> => {
    const w = t0 + ms - Date.now();
    if (w > 0) await page.waitForTimeout(w);
  };
  log.push(`${tag}: lock key -> ${ph1}; near input ${near ? 'found' : 'none'}; charges at launch ${await ch()}`);
  await crop(page, shots, tag, 'launch+0.0');
  await at(200);
  await crop(page, shots, tag, 'launch+0.2');
  const c0 = await ch();
  await page.keyboard.press('Space');
  await page.waitForTimeout(60);
  log.push(`  Space at +0.2 s (guard): charges ${c0} -> ${await ch()} (expect unchanged)`);
  await at(420);
  await crop(page, shots, tag, 'launch+0.4');
  await at(700);
  await crop(page, shots, tag, 'launch+0.7-live');
  const c1 = await ch();
  await page.keyboard.press('ArrowUp');
  const tSpend = Date.now();
  await page.waitForTimeout(40);
  await crop(page, shots, tag, 'spent+0.04');
  log.push(`  Up at +0.7 s: charges ${c1} -> ${await ch()} (expect -1)`);
  await page.waitForTimeout(Math.max(0, tSpend + 150 - Date.now()));
  await crop(page, shots, tag, 'spent+0.15');
  const c2 = await ch();
  await page.keyboard.press('KeyW');
  await page.waitForTimeout(40);
  log.push(`  W at +0.15 s after spend (rearm): charges ${c2} -> ${await ch()} (expect unchanged)`);
  await page.waitForTimeout(Math.max(0, tSpend + 260 - Date.now()));
  await crop(page, shots, tag, 'spent+0.26');
  await page.waitForTimeout(Math.max(0, tSpend + 450 - Date.now()));
  await crop(page, shots, tag, 'spent+0.45');
  const c3 = await ch();
  await page.keyboard.press('Space');
  await page.waitForTimeout(40);
  log.push(`  Space at +0.45 s after spend: charges ${c3} -> ${await ch()} (expect -1 if one was left)`);
  await page.waitForTimeout(200);
  await crop(page, shots, tag, 'after2');
  // The rest: Space at each prompt; full frames through the ending.
  let lastTexts = '';
  let prompts = 0;
  let shotsEnd = 0;
  let loops = 0;
  while (Date.now() - t0 < 90000) {
    const ph = await ev<string>(page, 'window.__moe.phase()');
    if (ph !== 'flight') break;
    const texts = (await ev<{ t: string }[]>(page, 'window.__moe.texts()')).map((x) => x.t).join(' | ');
    const st = await ev<{ save: boolean }>(page, 'window.__finale.state()');
    const v = await ev<{ active: boolean; lead: boolean } | null>(page, 'window.__finale.view()');
    if ((v?.active === true || v?.lead === true) && shotsEnd < 10 && loops++ % 4 === 0) {
      await full(page, shots, tag, `ending${shotsEnd++}`);
    }
    if ((/TAP!|SAVE/.test(texts) || st.save) && texts !== lastTexts) {
      if (prompts < 6) await full(page, shots, tag, `prompt-${prompts}`);
      await page.waitForTimeout(250);
      const a = await ch();
      await page.keyboard.press('Space');
      await page.waitForTimeout(40);
      log.push(`  prompt "${texts.slice(0, 80)}" save=${st.save}: Space, charges ${a} -> ${await ch()}`);
      prompts++;
    }
    lastTexts = texts;
    await page.waitForTimeout(60);
  }
  await page.waitForFunction("!!document.querySelector('.ue .uc-main')", undefined, { timeout: 60000 });
  await page.waitForTimeout(1200);
  await full(page, shots, tag, 'endcard');
  await page.keyboard.press('Space');
  await page.waitForTimeout(1500);
  log.push(`  Space on the end card -> phase ${await ev<string>(page, 'window.__moe.phase()')}; errors: ${errors.length ? errors.join(' / ') : 'none'}`);
  await full(page, shots, tag, 'after-space-on-card');
  await ctx.close();
  return shots;
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const log: string[] = [];
  for (const [W, H] of SIZES) {
    const shots = await one(browser, W, H, log);
    const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
    const sp = await ctx.newPage();
    const cells = shots.map((s) => `<div style="display:inline-block;margin:3px;vertical-align:top;${s.label.startsWith('launch') || s.label.startsWith('spent') || s.label === 'after2' ? '' : 'width:380px'}"><img src="data:image/png;base64,${readFileSync(s.file).toString('base64')}" style="display:block;max-width:380px"><div style="color:#fff;font:11px monospace">${s.label}</div></div>`).join('');
    await sp.setContent(`<body style="margin:0;background:#222"><div style="color:#ff0;font:14px monospace;padding:4px">keys ${W}x${H}</div>${cells}</body>`);
    await sp.screenshot({ path: `${OUT}/../keys-${W}x${H}-sheet.png`, fullPage: true });
    await ctx.close();
  }
  console.log(log.join('\n'));
  await browser.close();
}

void main();
