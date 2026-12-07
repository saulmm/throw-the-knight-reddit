/**
 * The game page's entry, kept tiny so it runs as soon as it arrives: it asks for init and starts the day's field in a
 * worker (fieldEarly.ts), then loads the game itself (gameMain.ts: Phaser and the scene, most of the bytes). The build
 * preloads that chunk from the page (vite.config.ts), so the split costs no extra round trip (perf5).
 */
import './fieldEarly';

// Phaser first, on its own (load3): its evaluation and the game's are two tasks, not one long task of about 450 ms at
// 4x CPU. The page preloads both chunks (vite.config.ts), so the order adds no round trip.
void import('phaser').then(() => import('./gameMain'));
