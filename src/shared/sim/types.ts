import type { TwistId } from './twist';
import type { Band, Crater, Terrain } from './terrain';
import type { CREATURES, FLIERS, OBJECTS } from './tuning';

/** The zone creatures (tuning CREATURES, creatures.ts). */
export type CreatureKind = keyof typeof CREATURES.kinds;

export type FlierId = keyof typeof FLIERS;

export type ObjectKind = keyof typeof OBJECTS;

/** Kinds a player can place on tomorrow's field. The jackpot is generator-only. */
export type PlaceableKind = Exclude<ObjectKind, 'jackpot' | 'keg' | 'giantKeg' | 'rocket' | 'spring' | 'cannon' | 'pad' | 'cluster' | SkyKind | FormPickup>;

/** The transformation pickups (tuning FORMS), generator-only, and the forms they give. */
export type FormPickup = 'formBall' | 'formBouncy' | 'formBird' | 'formRocket';
export type FormKind = 'ball' | 'bouncy' | 'bird' | 'rocket';

/** The sky bombs (tuning SKY): high in the air, generator-only. */
export type SkyKind = 'gull' | 'mine' | 'cloud' | 'puff' | 'geese' | 'meteor';

/** One throw. The server replays this record and never trusts a client distance. */
export type ThrowRecord = {
  /** UTC date, YYYY-MM-DD. */
  day: string;
  flier: FlierId;
  /** Integer, 0 to INPUT_MAX. */
  power: number;
  /** Integer, 0 to INPUT_MAX. */
  angle: number;
  /** The player's inputs in the air, in tick order, at most MAX_INPUTS; each one acted when it was made. */
  inputs: ThrowInput[];
};

/** flap: spend a charge for lift. diveStart / diveEnd: the finger goes down and held, then up. */
export type InputKind = 'flap' | 'diveStart' | 'diveEnd';

export type ThrowInput = { tick: number; kind: InputKind };

export type FieldObject = {
  kind: ObjectKind;
  /** Centre position. */
  x: number;
  y: number;
  /** Player name for a placed object, null for a generated one. */
  owner: string | null;
  /** A cannon's firing angle in degrees over the horizontal (seeded by the generator); the arrow on it shows it. */
  angle?: number;
  /** A sky bomb's bob phase, 0 to 1 (seeded by the generator; sky.ts skyOffset). */
  phase?: number;
  /**
   * A special item's or a transformation bubble's grade (tuning RARE): absent
   * or 0 is the plain one, 1 the gold one (from RARE.goldFromTier), 2 the
   * legendary one (from RARE.legendFromTier). A higher grade acts stronger.
   */
  grand?: number;
  /** An Ice Day slide lure (iceLure.ts): a throw's traded field places these again on its own gaps. */
  lure?: true;
};

export type PlacedObject = {
  kind: PlaceableKind;
  x: number;
  owner: string;
};

export type Field = {
  day: string;
  /** Horizontal air speed, positive is a tailwind. */
  wind: number;
  length: number;
  /** Sorted by x. An object's index is its id in events. */
  objects: FieldObject[];
  /** The ground's shape: ground objects sit on it. */
  terrain: Terrain;
  /** Gold stars hanging in lines along good flight paths, sorted by x; they never block anything. */
  stars: Star[];
  /** Push gems hanging in the air, sorted by x: each one collected gives a push (flap) charge. */
  gems: Gem[];
  /** Slick ground patches, sorted by x0: almost no friction on them. */
  slicks: Slick[];
  /** Lava lakes (tuning LAVA), sorted by x0; absent on hand-made fields. */
  lavas?: Lava[];
  /** The x of the aim bomb, where good launches come down; the gold angle band aims at it. Absent on hand-made fields. */
  aim?: number;
  /** The day's twist (twist.ts), or absent on a day without one and on hand-made fields. */
  twist?: TwistId;
  /** The day's big dragon in the cloud band (dragonRide.ts), or absent (most days). */
  dragon?: SkyDragon;
  /** The zone creatures (creatures.ts), sorted by x; absent on hand-made fields. */
  creatures?: Creature[];
  /** Tail-wind streams in thin air (tuning HIGH_SKY.streams, sky.ts), sorted by x0; absent on hand-made fields. */
  streams?: Stream[];
  /** Lava vents (tuning VENT), sorted by x; absent on hand-made fields. */
  vents?: Vent[];
  /** Mirror crystals (tuning MIRROR), sorted by x; absent on hand-made fields. */
  mirrors?: Mirror[];
  /** The theme's hero things (tuning HERO, heroes.ts), sorted by x; absent on a plain day. Their look is the day's twist. */
  heroes?: Hero[];
  /**
   * The zone spans a later throw of the day turned round (vary.ts throwField); absent on throw 1. The day's craters are
   * kept on the generated field and laid on this one (terrain.ts cratersOn), so each stays under the bomb that dug it.
   */
  bands?: Band[];
};

/** A theme's hero thing at x (m): y is its centre (a circle) or the ground under it (a column), absolute. */
export type Hero = { x: number; y: number };

/** A tail-wind stream from x0 to x1 (m), centred y m high (absolute, over the profile already), HIGH_SKY.streams.half m each way. */
export type Stream = { x0: number; x1: number; y: number };

/** A lava vent on the ground at x (m): a column of fire VENT.height m tall above the ground there. */
export type Vent = { x: number };

/** A mirror crystal on the ground at x (m): MIRROR.height m tall, MIRROR.hw each side. */
export type Mirror = { x: number };

/** A zone creature standing on the ground at x (m); its feet follow the ground with the day's craters. */
/** leap (EARLY, from EARLY_SINCE): it leaps this many metres up to catch a knight passing over its touch box. */
export type Creature = { kind: CreatureKind; x: number; leap?: number };

/** The rare big dragon (tuning SKY_DRAGON): its place at tick 0 (m) and its bob phase, 0 to 1. dragonAt gives it at a tick. */
export type SkyDragon = { x: number; y: number; phase: number };

/** A star: its place and its line (stars of one line share `line`; `index` is its place in the line). */
/** A slick patch of ground from x0 to x1 (m): wet grass, mud, cobbles, moss, planks, ice, wet sand, crystal. */
export type Slick = { x0: number; x1: number };

/** A lava lake from x0 to x1 (m), sunk into the ground surface: touching it burns him and throws him high. */
export type Lava = { x0: number; x1: number };

/** A push gem: its place in metres. */
export type Gem = { x: number; y: number };

/**
 * `climb`: a star of the climb line (field.ts climbArc), which gives no charge when complete. `ground`: a star of a
 * glide trail (GLIDE_STARS) just over the ground in a dry stretch; it gives a star only, never a charge.
 */
export type Star = { x: number; y: number; line: number; index: number; lineSize: number; climb?: true; ground?: true };

/** tier is the zone index at the event's x (see zones.ts): the presentation escalates with it. */
type EventBase = { tick: number; x: number; y: number; tier: number };

export type SimEvent =
  | (EventBase & { type: 'launch' })
  /** A flap: one charge spent for lift. frenzy: a free push in FRENZY (no charge spent). */
  | (EventBase & { type: 'tap'; frenzy?: true })
  | (EventBase & { type: 'diveStart' })
  | (EventBase & { type: 'diveEnd' })
  /** Fever starts at a combo of FEVER.fromCombo and ends on an unforgiven ground contact. */
  /** A star collected; starLine when the last star of a line is collected (it gives a flap charge). */
  /** ground: a glide trail's star (GLIDE_STARS), just over the ground. */
  | (EventBase & { type: 'star'; star: number; line: number; index: number; ground?: true })
  | (EventBase & { type: 'starLine'; line: number })
  | (EventBase & { type: 'gem'; gem: number })
  /** A lava lake burned him and threw him high (index in field.lavas). Not a blast: the combo stays as it is. */
  | (EventBase & { type: 'lava'; lava: number })
  /** A lava vent's column threw him up and on (index in field.vents). Not a blast: the combo stays as it is. */
  | (EventBase & { type: 'vent'; vent: number })
  /** The theme's hero thing (index in field.heroes) kicked him on: a combo step. */
  | (EventBase & { type: 'hero'; hero: number; combo: number })
  /** A mirror crystal bounced him on with his speed (index in field.mirrors). Not a blast: the combo stays as it is. */
  | (EventBase & { type: 'mirror'; mirror: number })
  /** A zone creature (creatures.ts, index in field.creatures): a catcher grabs him first (creatureGrab), then every one launches him (creature). */
  | (EventBase & { type: 'creatureGrab'; creature: number; kind: CreatureKind })
  | (EventBase & { type: 'creature'; creature: number; kind: CreatureKind })
  | (EventBase & { type: 'creatureRide'; creature: number; kind: CreatureKind })
  | (EventBase & { type: 'creatureAct'; kind: CreatureKind })
  | (EventBase & { type: 'creatureToss'; kind: CreatureKind; aimed?: true; target?: number })
  /** The blue spring threw the flier up; the red rocket ride starts, and ends with a burst or a jump off. */
  | (EventBase & { type: 'spring'; object: number; combo: number })
  | (EventBase & { type: 'rocketStart'; object: number; combo: number })
  | (EventBase & { type: 'rocketEnd'; burst: boolean })
  /** The cannon caught him; it fires after its fuse, or at once on a push (early). */
  | (EventBase & { type: 'cannonIn'; object: number; combo: number })
  | (EventBase & { type: 'cannonFire'; object: number; early: boolean })
  /** The glide's goal (POST_GOAL): he slid slowly past the distance post `post` (m), for `stars` stars. */
  | (EventBase & { type: 'postPass'; post: number; stars: number })
  /** Zone specials (specials.ts): the bell bomb's second ring, the windmill's fling, the bell tower's ring (`set`: bombs it set off). */
  | (EventBase & { type: 'bellRing'; object: number; combo: number })
  | (EventBase & { type: 'windmill'; object: number; combo: number })
  | (EventBase & { type: 'towerRing'; object: number; combo: number; set: number })
  /** The Clockwork Forge's steam piston punched him forward (zones5a). */
  | (EventBase & { type: 'piston'; object: number; combo: number })
  /** The Banquet's and the Temple's elements (specials.ts): the giant spoon's flip and the golden idol's gust; a plum pudding's jelly bounce (`left`: bounces still to come). */
  | (EventBase & { type: 'spoon'; object: number; combo: number })
  | (EventBase & { type: 'idol'; object: number; combo: number })
  | (EventBase & { type: 'jelly'; object: number; left: number })
  /** The spring pad bounced him: the higher he fell from, the higher he goes. */
  | (EventBase & { type: 'padBounce'; object: number; combo: number })
  /** The cluster bomb's small bombs pop under him one after another: index 0 to RIDES.clusterPops - 1. */
  | (EventBase & { type: 'clusterPop'; object: number; index: number; combo: number })
  /** A transformation bubble: he becomes `form` for a while (a combo step); formEnd when it wears off. */
  | (EventBase & { type: 'formStart'; object: number; form: FormKind; combo: number })
  | (EventBase & { type: 'formEnd'; form: FormKind })
  /** The dragon ride (dragonRide.ts): he lands on its back (a combo step), its one fire-breath dash, and the toss at the end. */
  | (EventBase & { type: 'dragonBoard'; combo: number })
  | (EventBase & { type: 'dragonDash' })
  | (EventBase & { type: 'dragonToss'; aimed?: true; target?: number })
  | (EventBase & { type: 'feverStart' })
  | (EventBase & { type: 'feverEnd' })
  /** FRENZY (tuning FRENZY): free pushes from a combo of FRENZY.fromCombo; the ground cannot break the combo in it; it ends when its time runs out. */
  | (EventBase & { type: 'frenzyStart' })
  | (EventBase & { type: 'frenzyEnd' })
  | (EventBase & { type: 'groundHit' })
  | (EventBase & { type: 'rest' })
  /** combo counts the boosts (blast, drum, dragon, jackpot) since the last ground contact, 1 for the first. */
  | (EventBase & { type: 'bounce'; object: number; combo: number })
  | (EventBase & { type: 'lift'; object: number; combo: number })
  | (EventBase & { type: 'slow'; object: number })
  | (EventBase & { type: 'stop'; object: number })
  | (EventBase & { type: 'jackpot'; object: number; combo: number })
  | (EventBase & { type: 'nearMiss'; object: number })
  /** Position is the pot centre. */
  /** slam: the flier was diving when he hit the bomb, so the blast kicked harder and steeper. */
  /** armed: a BOOST since the last blast (ARMED) made it kick harder; aimed: it also found a target (target). */
  | (EventBase & { type: 'blast'; object: number; combo: number; slam: boolean; breath?: true; armed?: true; aimed?: true; target?: number });

export type SimEventType = SimEvent['type'];

export type SimResult = {
  /** Metres from the launch point, floored to 0.1. Never negative. */
  distance: number;
  ticks: number;
  /** Sorted by tick. */
  events: SimEvent[];
  /** Every crater in the ground after this throw (the ones it started with and the ones it dug), placed on the generated field (terrain.ts cratersOff). */
  craters: Crater[];
  /** The highest point the flier's base reached, in metres over the launch ground (y = 0), floored to 0.1. */
  maxHeight: number;
};
