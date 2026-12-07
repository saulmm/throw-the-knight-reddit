/**
 * The catapult crew: the game's own three characters, who stand name signs on a quiet field (judge audit JUDGE-1,
 * advisor 2026-11-19). On a day with fewer than three other players a new player otherwise flies over an empty field.
 * The crew is honest about what it is: no u/ name, no snoovatar, a grey board with a small castle mark, never on the
 * leaderboard. Their distances are a beginner's, seeded by the day, so a first throw can beat them ("You beat the
 * crew!"). Presentation only: the sim and the server never see a crew sign.
 */
import { dailyRng, nextFloat } from './sim/rng';

export type CrewMember = { id: string; label: string; rows: readonly string[] };

/** Signs of real players at which the crew has stood aside completely. */
export const CREW_GIVES_WAY_AT = 3;

/**
 * The faces, 12 x 12 texels in the round frame, typed by hand, light from the upper left. Nearest first: the crew
 * member furthest out leaves first as real players arrive.
 */
export const CREW: readonly CrewMember[] = [
  {
    // Bert, the loader: a red bandana and a brown beard.
    id: 'bert',
    label: 'Bert',
    rows: [
      '............',
      '............',
      '...OOOOOO...',
      '..ORLRRRrO..',
      '..ORRRRRrO..',
      '..OffffffO..',
      '..OfKffKsO..',
      '..OffffffO..',
      '..ODfmmfDO..',
      '...ODDDDO...',
      '....OOOO....',
      '............',
    ],
  },
  {
    // Mags, the spotter: a green hood over an orange fringe, and freckles.
    id: 'mags',
    label: 'Mags',
    rows: [
      '............',
      '....OOOO....',
      '...OGGGGO...',
      '..OGgGGGGO..',
      '..OGHHHHGO..',
      '..OHffffHO..',
      '..OfKffKsO..',
      '..OpffffpO..',
      '...OfmmsO...',
      '...OGGGGO...',
      '....OOOO....',
      '............',
    ],
  },
  {
    // The operator: the big knight at the catapult, an open helmet with a blue plume and a brown moustache.
    id: 'operator',
    label: 'Operator',
    rows: [
      '......bB....',
      '.....bBB....',
      '...OOOOOO...',
      '..OLBBBBSO..',
      '..OBOOOOSO..',
      '..OOffffOO..',
      '..OfKffKsO..',
      '..OffffffO..',
      '..OMMMMMMO..',
      '...OffffO...',
      '....OOOO....',
      '............',
    ],
  },
];

export const CREW_COLOURS: Readonly<Record<string, string>> = {
  O: '#3f3f61',
  K: '#1b192e',
  f: '#f2d08d',
  s: '#d1945e',
  m: '#9e5942',
  R: '#eb493b',
  r: '#b2243c',
  L: '#f0f7fa',
  D: '#854032',
  M: '#854032',
  G: '#4f9e4a',
  g: '#a3d672',
  H: '#d97d21',
  p: '#eb8a7a',
  B: '#adbdcc',
  S: '#6f7894',
  b: '#323ba6',
};
/** The portraits' background: the grey of the crew's boards. */
export const CREW_BACKDROP = '#dde5eb';

/** Each member's distance range (m): where a first-time throw often lands, the operator the furthest. */
const RANGES: readonly [number, number][] = [
  [110, 170],
  [200, 280],
  [300, 380],
];

export type CrewSign = { member: CrewMember; dist: number };

/**
 * The crew's signs on `day` beside `realSigns` other players' signs: CREW_GIVES_WAY_AT - realSigns of them, nearest
 * first. Seeded by the day: the same for everyone.
 */
export function crewSigns(day: string, realSigns: number): CrewSign[] {
  const n = Math.max(0, Math.min(CREW.length, CREW_GIVES_WAY_AT - realSigns));
  const rng = dailyRng(day, 'crew/signs');
  const all = CREW.map((member, i) => {
    const [lo, hi] = RANGES[i] ?? [150, 250];
    return { member, dist: Math.round((lo + nextFloat(rng) * (hi - lo)) * 10) / 10 };
  });
  return all.slice(0, n);
}

/** "You beat the crew!": this scored throw is the first today past every crew sign on the field. */
export function beatsCrew(signs: readonly CrewSign[], distance: number, earlier: readonly number[]): boolean {
  const far = Math.max(0, ...signs.map((s) => s.dist));
  return far > 0 && distance > far && earlier.every((d) => d <= far);
}
