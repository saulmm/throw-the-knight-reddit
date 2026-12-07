import { defineConfig } from 'vitest/config';

/**
 * The CPU-heavy sim files (each flies thousands of sample throws). On a shared machine they starved each other and
 * timed out in most full runs (2026-11-20), though each passes alone. They run in their own project, two at a time after the rest,
 * with a generous timeout; what they check is unchanged.
 */
const HEAVY = [
  'src/shared/sim/field.test.ts',
  'src/shared/placements.test.ts',
  'src/shared/sim/sim.test.ts',
  'src/client/splash/daily.test.ts',
  'src/shared/sim/sky.test.ts',
];

// tsc --build writes compiled test files to dist/types, so limit the run to sources.
export default defineConfig({
  test: {
    // The field generator flies many sample throws per day; under a busy machine 5 s is too tight.
    testTimeout: 30_000,
    projects: [
      { extends: true, test: { name: 'unit', include: ['src/**/*.test.ts'], exclude: HEAVY } },
      { extends: true, test: { name: 'heavy', include: HEAVY, testTimeout: 300_000, maxWorkers: 2, sequence: { groupOrder: 1 } } },
    ],
  },
});
