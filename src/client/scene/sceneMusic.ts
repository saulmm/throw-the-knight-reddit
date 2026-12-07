import { createMusic, type Music } from '../audio/music';
import { THEME_OF } from '../audio/themes';
import { biomeAt, zoneOrder, type BiomeId } from '../../shared/sim/zones';
import { slideGap } from './flight';
import type { GameScene } from './GameScene';

const MUSIC = new WeakMap<GameScene, Music>();

/** The scene's music (installMusic), for a duck from another module: `musicOf(gs)?.duck(0.5, 600)`. */
export function musicOf(gs: GameScene): Music | undefined {
  return MUSIC.get(gs);
}

/**
 * The zone music in the scene (user, 2026-11-16: "some ambient music (low) per zone"). The aim screen plays
 * the Camp theme softly; in flight the theme follows the zone under the knight and changes on the next bar
 * line with a cross-fade; after the stop it stays, soft. Big blasts, combo words, records and the ending
 * tension duck it; FRENZY and the dragon ride add a brighter layer. Everything listens on the scene bus, so
 * the flight code has no music calls. The engine is src/client/audio/music.ts; docs/sound.md has the table.
 *
 * Hook for other modules: `musicOf(gs)?.duck(amount, ms)` (for example the end's heartbeat).
 */
export function installMusic(gs: GameScene): Music {
  const music = createMusic(gs.sfxMap.sfx);
  MUSIC.set(gs, music);
  let order: readonly BiomeId[] | null = null;
  let orderDay = '';
  /** Why the bright layer is on: FRENZY (or a combo of 10 and more), the dragon. */
  let frenzy = false;
  let dragon = false;
  let lastTension = 0;
  const bright = (): void => music.bright(frenzy || dragon);

  const zoneTheme = (x: number): string => {
    if (order === null || orderDay !== gs.field.day) {
      orderDay = gs.field.day;
      order = zoneOrder(orderDay);
    }
    return THEME_OF[biomeAt(order, x)];
  };

  music.play('camp');
  music.mood('aim');

  gs.events.on('update', () => {
    const p = gs.phase;
    if (p.kind !== 'flight') return;
    music.play(zoneTheme(p.runner.position().x));
    // The ending tension: on the slide toward the next bomb the music sinks as the gap closes (held while it lasts).
    const st = p.runner.state;
    if (!st.grounded) return;
    const now = gs.time.now;
    if (now - lastTension < 120) return;
    const sl = slideGap(gs, p.runner);
    if (sl === null || sl.gap > 15) return;
    lastTension = now;
    music.duck(0.35 + 0.4 * (1 - sl.gap / 15), 400);
  });

  gs.bus.on('phaseChanged', (e) => {
    if (e.to === 'angle' || e.to === 'fire') {
      // A new aim: back to the Camp theme, soft, on the next bar.
      if (e.to === 'angle') music.play('camp');
      music.mood('aim');
      frenzy = false;
      dragon = false;
      bright();
    } else if (e.to === 'flight') music.mood('flight');
    else if (e.to === 'landed' || e.to === 'result') {
      music.mood('rest');
      frenzy = false;
      dragon = false;
      bright();
    }
  });

  gs.bus.on('sim', (e) => {
    const type: string = e.type;
    switch (type) {
      case 'blast':
      case 'jackpot':
      case 'cannonFire': {
        // Big blasts (kegs, the jackpot, slams, the cannon) duck the music, a small pot only a little.
        const i = 'object' in e ? e.object : -1;
        const k = gs.field.objects[i]?.kind;
        const big = type !== 'blast' || k === 'keg' || k === 'giantKeg' || (e.type === 'blast' && e.slam);
        music.duck(big ? 0.55 : 0.3, big ? 450 : 220);
        break;
      }
      case 'lava':
        music.duck(0.5, 500);
        break;
      case 'dragonBoard':
        dragon = true;
        bright();
        break;
      case 'dragonToss':
        dragon = false;
        bright();
        break;
      // FRENZY (another branch adds these sim events): the bright layer for its length.
      case 'frenzyStart':
        frenzy = true;
        bright();
        break;
      case 'frenzyEnd':
        frenzy = false;
        bright();
        break;
      case 'rest':
        music.mood('rest');
        break;
      default:
        break;
    }
  });

  gs.bus.on('comboStep', (e) => {
    // The combo word: a duck under it, deeper on the big rungs.
    if (e.combo >= 3) music.duck(e.combo >= 10 ? 0.7 : e.combo === 5 || e.combo === 8 ? 0.55 : 0.4, e.combo >= 10 ? 1100 : 450);
    if (e.combo >= 10 && !frenzy) {
      frenzy = true;
      bright();
    }
  });
  gs.bus.on('comboBroken', () => {
    frenzy = false;
    bright();
  });
  gs.bus.on('recordPassed', () => music.duck(0.65, 1400));
  gs.bus.on('throwEnded', (e) => {
    if (e.newBest || e.newRecord) music.duck(0.6, 1500);
  });

  if (import.meta.env.DEV) Object.assign(window, { __music: music });
  return music;
}
