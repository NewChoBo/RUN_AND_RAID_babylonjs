/**
 * The siege wagon's parts and where they hang. tools/assets/raid-arena/wagon-pieces.ts builds each
 * part around its own pivot and the raid scene places the parts by the same measures, so every
 * driver draws the same wagon. Metres; a joint's offset is from its parent's pivot.
 */
export const RAID_WAGON_RIG = {
  /** The chassis pivot above the suspension. */
  chassisY: 1.05,
  /** The cargo and the commander stand on the deck. */
  deckHeight: 1.3,
  /** The commander's pivot behind the wagon's centre. */
  commanderZ: -0.64,
  wheelRadius: 0.77,
  /** Wheel hubs to each side of the centre line, and ahead of and behind it. */
  halfTrack: 1.62,
  axleZ: 1.13,
  /** The banner's standard on the cargo, turned to face back, and the knot of its cloth. */
  standard: { x: 1.24, z: 1.25 },
  bannerKnotY: 2.27,
  commander: {
    /** The rider's scale. Its joints and parts are measured before this scale. */
    scale: 0.74,
    hipY: 1.03,
    head: { x: 0, y: 0.61, z: -0.03 },
    /** The shoulder that holds the staff, and the free one mirrored. */
    shoulder: { x: 0.23, y: 0.48, z: 0.02 },
    armSpan: 1.44,
    armDrop: 1.11,
    legHeight: 0.72,
    kneeReach: 0.22,
    footSpread: 0.065,
    crouch: 0.35,
    /** The staff's grip from the shoulder, before the arm's span and drop. */
    grip: { x: 0.49, y: -0.45, z: -0.04 },
    /** How far the staff's parts are lifted above the grip. */
    shaftLift: 0.41,
    /** The knot of the staff's cloth above the grip. */
    clothY: 1.73 + 0.41,
    maskMountY: -0.055,
  },
} as const;

/** The parts of the wagon, each a model baked to `raid-wagon-<part>.glb`. */
export const RAID_WAGON_PARTS = [
  'chassis',
  'cargo',
  'banner',
  'wheel-left',
  'wheel-right',
  'legs',
  'body',
  'head',
  'arm-staff',
  'arm-free',
  'staff',
  'staff-band',
  'staff-cloth',
] as const;
export type RaidWagonPart = (typeof RAID_WAGON_PARTS)[number];
