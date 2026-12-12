import type { BarrierSurface } from '@run-and-raid/engine-core/runtime/barrier-mask.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { LightPattern, LightStyle } from '@run-and-raid/engine-core/fx.ts';
import type { skillKeys } from '#game/combat/skills/skill-rule.ts';
import type { CombatAction, Skill } from '#game/combat/combat-state.ts';
import type { CombatAttackVisual } from '../attack-effects.ts';

/** One ring of a shockwave. */
export interface ShockwaveRing {
  /** Where the ring runs, as a share of the wave's own radius. */
  readonly radiusScale: number;
  /** Ring width as a fraction of its radius. */
  readonly thickness?: number;
  /**
   * Ring width in metres, whatever its radius. A wave that only shows how far a hit reaches is
   * a thin line of one width; it is used in place of `thickness` where a wave is drawn from the
   * frame.
   */
  readonly width?: number;
  readonly height: number;
  /** How far the ring lifts off `height` as it fades. */
  readonly rise?: number;
  /**
   * How far above `height` the ring begins. It settles onto `height` as the wave spreads, the
   * way a burst leaves its caster's chest and comes down to the ground.
   */
  readonly startHeight?: number;
  readonly opacity: number;
  /** Defaults to the colour of whatever the wave belongs to. */
  readonly color?: string;
  /** Fade this ring on its own clock. A white core can go out before its coloured edge. */
  readonly fadeTicks?: number;
}

/**
 * A shockwave: rings that run outward from a point over the ground and stop at the edge of what
 * was hit. Every spreading ring in the game is one of these: the rings of a ground pulse, the
 * pulses of a field, the wave under a thrown hammer, and the wave of any area hit that has no
 * effect of its own. It leaves fast and slows; it never runs past the radius of the hit.
 */
export interface ShockwaveStyle {
  /** How large it starts, as a share of the radius of the hit. */
  readonly startScale: number;
  /** How long it takes to reach the radius, in ticks at 30 Hz. 0 stands at the radius at once. */
  readonly expandTicks: number;
  /** How hard it slows as it spreads: 2 unless said, 1 for an even pace. */
  readonly drag?: number;
  /** How long its rings last, in ticks at 30 Hz. */
  readonly lifeTicks: number;
  /** Ticks at full strength before the rings fade. A third of the life unless said. */
  readonly holdTicks?: number;
  readonly rings: readonly ShockwaveRing[];
}

export interface GroundPulseStyle extends LightStyle {
  readonly impactColor?: string;
  readonly castSeconds?: number;
  readonly lightTicks?: number;
  /** Ticks at full brightness before the light fades. Defaults to a third of its life. */
  readonly holdTicks?: number;
  readonly cracks?: {
    readonly color: string;
    readonly opacity: number;
    readonly radiusScale: number;
    readonly delayTicks: number;
    readonly fadeTicks: number;
  };
  readonly startWidth: number;
  readonly expandTicks: number;
  /** Decelerate the outward spread instead of growing at a constant rate. */
  readonly easeOut?: true;
  readonly reducedMotionOpacity: number;
  /** The rings of the pulse. They spread and fade with the pulse unless a ring says otherwise. */
  readonly rings?: readonly ShockwaveRing[];
  /** A short light at the contact point, drawn before the ring has spread. */
  readonly flash?: BurstLightStyle & { readonly height: number };
  /** Short upright lights standing on the spreading rim. Each shortens and dims on its own. */
  readonly rimStreaks?: LightStyle & {
    readonly count: number;
    readonly lifeTicks: number;
    readonly width: number;
    readonly height: number;
    readonly radiusScale: number;
  };
  readonly column?: LightStyle & {
    readonly ticks: number;
    readonly width: number;
    readonly height: number;
  };
  readonly dome?: {
    readonly color: string;
    readonly lifeTicks: number;
    readonly radiusScale: number;
    readonly heightScale: number;
    readonly opacity: number;
  };
  readonly particles: LightStyle & {
    readonly count: number;
    readonly lifeTicks: number;
    readonly width: number;
    readonly endWidth: number;
    readonly baseHeight: number;
    readonly lift: number;
    readonly rising?: true;
    /** Starting and ending distance as fractions of the effect radius. */
    readonly distance: readonly [number, number];
    readonly variation: number;
  };
}

/**
 * Stray strokes: short rays and broken, bent lines thrown off the edge of a burst or off a
 * turning weapon. They are a secondary element (docs/architecture/FX.md): small, uneven and gone
 * within a quarter of a second, so they roughen an outline without hiding it.
 */
export interface StrayStrokeStyle {
  /** Strokes of one burst. An ultimate throws half as many again. */
  readonly count: number;
  /** The longest life of a stroke. Each stroke lives 55-100% of it, after its own short delay. */
  readonly lifeTicks: number;
  /** Shortest and longest stroke, as shares of the radius. Strokes come in three sizes. */
  readonly lengthInRadii: readonly [number, number];
  /** Where a stroke starts, as a share of the radius from the centre. */
  readonly startInRadii: number;
  /** How far a stroke travels outward over its life, as a share of the radius. */
  readonly driftInRadii: number;
  /** 0 points straight out of the circle; 1 lies along it, the way a spin flings it. */
  readonly lean: number;
  /** The most a stroke bends from end to end, in radians. Each bends its own way. */
  readonly twist: number;
  /** The share of strokes drawn with a gap in the middle. */
  readonly breakChance: number;
  /** How far a stroke climbs from tail to head, as a share of its length. */
  readonly rise: number;
  readonly width: number;
  /** Height above the ground or, for a spin, above the hero's feet. */
  readonly height: number;
  readonly opacity: number;
}

/**
 * A cast aura: ribbons of light that wind around the caster while a skill is cast, so the cast
 * reads on the caster's own body before anything happens elsewhere. It belongs to the first
 * stage of an effect (docs/architecture/FX.md) and follows the caster.
 */
export interface AuraWispStyle {
  readonly color: string;
  /** A smoke pattern covers what is behind it; a light pattern is added to it. */
  readonly pattern: LightPattern;
  readonly count: number;
  /** How long one wisp takes to rise and thin out before another takes its place. */
  readonly lifeTicks: number;
  /** How far from the body the wisps start, in metres. They draw in as they rise. */
  readonly radius: number;
  /** Where a wisp starts and ends above the feet, in metres. */
  readonly height: readonly [number, number];
  /** How wide a wisp is when it starts and when it ends, in metres. */
  readonly width: readonly [number, number];
  readonly opacity: number;
}

/**
 * A gathering: what a skill with a windup shows while it winds up. Streaks are drawn in toward
 * the caster from the edge of what the skill will hit, faster and more of them as the windup
 * runs out, and a thin ring closes in from that edge. It is the first stage of the effect, and
 * it tells everyone how far the burst will reach before it comes.
 */
export interface GatheringStyle {
  readonly color: string;
  readonly count: number;
  /** How long one streak takes to reach the caster. */
  readonly lifeTicks: number;
  /** Shortest and longest streak, in metres. */
  readonly length: readonly [number, number];
  /** Where a streak starts and ends above the ground, in metres. */
  readonly height: readonly [number, number];
  readonly width: number;
  readonly opacity: number;
  /** The ring that closes from the edge of the hit to the caster. */
  readonly ring?: { readonly color: string; readonly opacity: number };
  /** Wisps that rise around the caster, stronger as the windup runs out. */
  readonly wisps?: AuraWispStyle;
}

/**
 * Light lanes: broad bands of light that shoot along the ground down every line a skill strikes
 * along, as wide as what they hit. A column of light can stand where they start, and bolts can
 * run down each lane. The lanes are the area of the hit, drawn.
 */
export interface PillarLaneStyle {
  /** The glow of each pillar, its frayed strands, and its bright spine. */
  readonly glowColor: string;
  readonly strandColor: string;
  readonly coreColor: string;
  /** The width of a pillar's glow in metres: the width of what it hits. */
  readonly width: number;
  /** How tall a pillar stands, in metres. */
  readonly height: number;
  /**
   * Ticks at 30 Hz the pillars stand together at the start before they leave it, then the ticks
   * a pillar takes to reach the end of its line at an even pace, and how long it all lasts. A
   * pillar stands where it hits, so a skill that hits as its pillars move takes these from its own
   * timing.
   */
  readonly holdTicks?: number;
  readonly extendTicks: number;
  readonly lifeTicks: number;
  readonly opacity: number;
  /** The electricity is redrawn every this many ticks. */
  readonly flickerTicks: number;
  /** How far the spine wanders from the middle, as a share of the pillar's half width. */
  readonly jag: number;
  /** Frayed strands beside the spine. */
  readonly strands: number;
  /**
   * The way each pillar will go, shown on the ground from the cast as a band as wide as the hit
   * with a line down its middle. A pillar wipes it out as it passes.
   */
  readonly path?: {
    readonly color: string;
    readonly opacity: number;
    /** Ticks at 30 Hz it takes to come up. */
    readonly fadeInTicks: number;
  };
}

export interface CastAuraStyle {
  readonly color: string;
  /** `normal` lays the ribbons over the picture, so a dark colour is dark. Added light unless said. */
  readonly blend?: 'normal';
  /** A thin line of light along each ribbon. A dark ribbon needs one to be seen against the dark. */
  readonly edgeColor?: string;
  /** Wisps that rise around the caster while the aura lasts. */
  readonly wisps?: AuraWispStyle;
  /** How long the aura lasts from the cast, in ticks at 30 Hz. */
  readonly ticks: number;
  readonly ribbons: number;
  /** How far from the caster the ribbons turn, in metres. Each takes its own share of it. */
  readonly radius: number;
  /** The lowest and highest ribbon above the caster's feet, in metres. */
  readonly height: readonly [number, number];
  /** The longest a ribbon grows around the caster, in radians. */
  readonly arc: number;
  /** Turns around the caster over the aura's life. */
  readonly turns: number;
  /** The most a ribbon's ring leans from level, in radians. */
  readonly tilt: number;
  readonly width: number;
  readonly opacity: number;
}

/**
 * Speed lines: thin lines that flick backward past something fast and are replaced. They are what
 * makes speed readable, so they stay thin and long; a thick one reads as a solid thing. A dash
 * has them beside the body and a flying effect has them behind it.
 */
export interface SpeedLineStyle {
  readonly count: number;
  /** How long one line lasts before another takes its place. */
  readonly lifeTicks: number;
  /** Shortest and longest line, in metres. They come in three lengths and never line up. */
  readonly length: readonly [number, number];
  /** How far to either side of the path they lie, in metres. */
  readonly spread: number;
  /**
   * The lowest and highest line, in metres: above the ground for a dash, above and below its own
   * height for a flying effect.
   */
  readonly height: readonly [number, number];
  readonly width: number;
  readonly opacity: number;
}

/**
 * A dash wake: the long streak a fast mover leaves behind and the speed lines beside the body.
 * Every dash has one unless its skill turns it off.
 */
export interface DashWakeStyle {
  readonly color: string;
  /** The long streak behind the mover, drawn as a pair off the shoulders. `width` is the pair's. */
  readonly streak: {
    /** How much of the path just travelled it covers, in seconds, up to `maxLength` metres. */
    readonly seconds: number;
    readonly maxLength: number;
    readonly width: number;
    readonly height: number;
    readonly opacity: number;
  };
  readonly lines: SpeedLineStyle;
}

/**
 * A slash arc: the crescent of light a cut leaves in the air, far larger than the blade that made
 * it. It is drawn in quickly along the cut, stands for a moment and wears away from where the
 * cut began. Thinner echoes follow the main crescent. Every skill that cuts has one unless its
 * style turns it off.
 */
export interface SlashArcStyle {
  /** The colour of the main crescent. */
  readonly color: string;
  /** The colour of the echoes. Defaults to the hero's own colour. */
  readonly echoColor?: string;
  /** How long the arc lasts from the cut, in ticks at 30 Hz. */
  readonly ticks: number;
  /** How far from the cutter the crescent stands, as a share of the reach of the hit. */
  readonly reachInRadii: number;
  /** The angle the crescent spans when the hit has no angle of its own, in radians. */
  readonly sweep: number;
  /** The widest part of the main crescent, in metres. */
  readonly thickness: number;
  /**
   * The share of `thickness` drawn at full strength, 0.7 when absent. Near 1 the cut is a solid
   * band; well under it a thin hot line runs along a soft halo the full width.
   */
  readonly core?: number;
  /** How far the cutting plane leans from level, in radians. A quarter turn is an upright cut. */
  readonly tilt: number;
  /** The main crescent and its echoes. */
  readonly layers: number;
  /** The height of the cut above the cutter's feet, in metres. */
  readonly height: number;
  readonly opacity: number;
}

/**
 * What a spin lays round its caster for as long as it turns: light on the ground over the reach
 * of the spin, and cuts scribbled round the caster on every beat of its hits.
 */
export interface SpinFieldStyle {
  /**
   * The light on the ground. It is the body of the spin (docs/architecture/FX.md): it fills the
   * circle the spin hits, follows the caster and goes when the spin ends.
   */
  readonly ground: LightStyle & {
    /** How large it starts, as a share of the radius of the spin. */
    readonly startScale: number;
    /** How long it takes to reach the radius, in ticks at 30 Hz. */
    readonly growTicks: number;
    /** How long before the spin ends it starts to fade, in ticks at 30 Hz. */
    readonly fadeTicks: number;
  };
  /**
   * What bursts out of the caster's body on each beat of the spin, the first with the cast: one
   * of `bodyBursts`, whose pieces leave all round, across the picture. It is not a hit, so it has
   * no `HitKind`. `height` is how high the middle of the body stands above the feet, in metres.
   */
  readonly flash?: HitBurstStyle & { readonly height: number };
  /**
   * Cuts thrown on each beat of the spin, each its own way: a crescent of `slashArc` facing any
   * way round, leaning its own way and at its own height. None line up or start together. Each
   * starts by the body and curls out to its reach as it is drawn, so the cuts come out of the
   * caster rather than ring it.
   */
  readonly slashes?: {
    readonly slashArc: SlashArcStyle;
    /** Cuts on each beat. */
    readonly perBeat: number;
    /** The shortest and longest reach of a cut, as shares of the radius of the spin. */
    readonly reachInRadii: readonly [number, number];
    /** How far out the end a cut starts from lies, as a share of the cut's reach. */
    readonly fromInReach: number;
    /** The lowest and highest a cut stands above the caster's feet, in metres. */
    readonly height: readonly [number, number];
    /** The most a cut leans from level either way, in radians. */
    readonly tilt: number;
    /** The narrowest and widest angle a cut covers, in radians. */
    readonly sweep: readonly [number, number];
    /** The latest a cut starts after its beat, as a share of the beat. */
    readonly spread: number;
  };
}

/**
 * A blade wave: the blade of light a cut throws ahead of itself. It is one clean shape, a bright
 * leading edge with a softer body behind it, and speed lines that trail straight back. It is not
 * a sword trail: nothing about it is rough, layered or scattered. It is the whole point of a
 * skill that throws one, so the cutter draws no arc of their own.
 */
export interface BladeWaveStyle {
  /**
   * Lying level, standing upright, two blades that cross, or a fang: a tall blade that stands on
   * the ground on a broad base and tears along it, with a smaller one in its wake. A continuous
   * crescent either lies level or cuts through the ground with its lower tip buried.
   */
  readonly form: 'level' | 'upright' | 'cross' | 'fang' | 'crescent' | 'buriedCrescent';
  /** The colour of the leading edge. */
  readonly color: string;
  /** The colour of the body behind the edge. The speed lines take the colour of the edge. */
  readonly bodyColor: string;
  /**
   * Half the length of the blade from tip to tip, in metres. A level or crossed blade is never
   * shorter than what it hits is wide; an upright one stands this tall whatever it hits.
   */
  readonly halfSpan: number;
  /** Scale the authored blade from its launch size about the ground as it travels, in metres. */
  readonly growth?: { readonly distance: number; readonly endScale: number };
  /** How far the body reaches from the leading edge to the back, in metres. */
  readonly depth: number;
  /** A short fading wake behind a crescent, measured back from its cutting edge in metres. */
  readonly wake?: { readonly length: number; readonly color: string; readonly opacity: number };
  /** How thick the blade is across its flat side, in metres. */
  readonly thickness: number;
  /** The height of the middle of the blade above the ground, in metres. */
  readonly height: number;
  readonly opacity: number;
  /**
   * The light the blade gives off: a soft halo around it and a patch of light on the ground under
   * it. It is faint. The blade is the light source, not the glow.
   */
  readonly glow: {
    readonly color: string;
    readonly opacity: number;
    /** How far past the blade the halo reaches, as a share of the blade's own size. */
    readonly reach: number;
  };
  /**
   * Where the speed lines leave the blade, as a share of its depth behind the front: 0.7 unless
   * said, which is its back. A small share combs the lines through the blade itself.
   */
  readonly linesFrom?: number;
  /** The speed lines behind the blade. They spread over the blade's own length. */
  readonly lines: Pick<SpeedLineStyle, 'count' | 'lifeTicks' | 'length' | 'width' | 'opacity'>;
}

/**
 * What a hit is made of: the weapon that struck or the element it carries. Each kind bursts in
 * its own shape (`HitBurstStyle`). A hero picks the kind with `weaponImpact` or the element of
 * its attack, and may tint it (`HitBurstPick`).
 */
export type HitKind = WeaponImpact | 'physical' | 'magic' | 'fire' | 'ice' | 'lightning' | 'poison';

/** The core of a hit burst: the flash at the point the hit lands. */
export interface HitCoreStyle extends LightStyle {
  /** Its width as it opens, in metres. It is open within the first quarter of its life. */
  readonly width: readonly [number, number];
  /** Its height as a share of its width. Below 1 it is drawn out along the way the hit went. */
  readonly stretch: number;
  readonly ticks: number;
}

/**
 * The pieces a hit throws: they leave the contact mostly the way the hit went, each at its own
 * angle and distance, never evenly (docs/architecture/FX.md), and are gone within a third of a
 * second.
 */
export interface HitSprayStyle {
  /**
   * What each piece is: a streak of light, an angular shard, a chunk that tumbles and falls, a
   * drop, an ember (a spark with a short tail), or an arc of electricity that forks and flickers.
   */
  readonly form: 'streak' | 'shard' | 'chunk' | 'drop' | 'ember' | 'arc';
  /** Pieces of a skill's hit. A basic attack throws fewer, an ultimate more. */
  readonly count: number;
  /** The longest life of a piece. Each lives 55-100% of it, after its own short delay. */
  readonly lifeTicks: number;
  /**
   * How widely the pieces scatter around the way the hit went, in radians: about the spread of
   * most of them to either side. It is a leaning, not an edge: a piece now and then flies wider.
   * Small for a cut or a shot, wide for light that blooms at the contact; π throws them all round.
   */
  readonly spread: number;
  /** The share of pieces that fly well off the way, sideways or back, smaller and fainter. */
  readonly strays: number;
  /** Shortest and longest piece, in metres. Pieces come in three sizes. */
  readonly length: readonly [number, number];
  /** How thick a piece is, in metres: a streak's or an arc's line, a shard's, chunk's or drop's girth, an ember's glow. */
  readonly width: number;
  /** How far from the contact a piece starts, and how far it travels over its life, in metres. */
  readonly start: number;
  readonly reach: number;
  /** How far a piece has fallen by the end of its life, in metres. Below 0 it rises. */
  readonly fall: number;
  /** The most a piece bends from end to end, in radians; an arc's jag as a share of its length. */
  readonly bend: number;
  /** The share of pieces drawn with a gap in them. */
  readonly breakChance: number;
  readonly opacity: number;
}

/** What makes a kind of hit read at a glance, besides its core and its pieces. */
export type HitMarkStyle =
  /** A cut across the body, drawn in at once and thinning as it fades. */
  | {
      readonly kind: 'cut';
      readonly length: number;
      readonly width: number;
      readonly ticks: number;
      readonly opacity: number;
    }
  /** A flattened puff of dust and pressure across the way the hit went. */
  | (LightStyle & {
      readonly kind: 'puff';
      readonly width: readonly [number, number];
      /** Its height as a share of its width. */
      readonly stretch: number;
      readonly ticks: number;
    })
  /** A tongue of flame that leans the way the hit went. */
  | {
      readonly kind: 'tongue';
      readonly width: number;
      readonly height: number;
      readonly ticks: number;
      readonly opacity: number;
      /** How far the tongue leans toward the way the hit went, as a share of the way there. */
      readonly lean: number;
    };

/**
 * A hit burst (피격 폭발): what a hit does where it lands. A core at the contact, the mark of its
 * kind, and pieces thrown away from whoever struck. Every hit has one, for its kind; a heavier hit
 * is bigger, a hit that repeats is small, a basic attack is smaller than a skill and an ultimate
 * is the biggest. With reduced motion only the core shows. A burst out of a body that is not a hit
 * (`bodyBursts`) is made of the same parts.
 */
export interface HitBurstStyle {
  /** The colour of the pieces and the mark. A hero may tint it. */
  readonly color: string;
  readonly core: HitCoreStyle;
  readonly spray: HitSprayStyle;
  readonly mark?: HitMarkStyle;
}

/** What a hero changes of the hit burst of its kind. */
export interface HitBurstPick {
  /** The colour of the pieces and the mark, in place of the kind's. */
  readonly tint?: string;
}

export interface OrbFlightStyle {
  name: string;
  size: Vec3;
  rim: string;
  center: string;
  height: number;
  ripplePerTick: number;
  halo: LightStyle & { width: number; widthRipple: number };
  wake?: LightStyle & {
    width: number;
    widthRipple: number;
    length: number;
    bend: number;
    rise: number;
    fadeInDistance: number;
    segments: number;
  };
}

export interface AreaFlameStyle {
  readonly seconds: number;
  readonly riseSeconds: number;
  readonly rim: { readonly color: string; readonly opacity: number };
  readonly flames: readonly {
    readonly offset: readonly [number, number];
    readonly width: number;
    readonly height: number;
  }[];
}

export interface FirePillarStyle {
  readonly seconds: number;
  readonly riseSeconds: number;
  /** The warning rim breathes between `opacity * (1 - pulse)` and `opacity` before the hit. */
  readonly warning: { readonly color: string; readonly opacity: number; readonly pulse?: number };
  /** The rim flares on the damage tick, then settles to the fading warning strength. */
  readonly strikeRim?: { readonly opacity: number; readonly seconds: number };
  /** Scales the central flames so the caster and targets stay readable inside the column. */
  readonly flameOpacity?: number;
  /** Upright flames standing on the hit circle from the damage tick. */
  readonly curtain?: {
    readonly count: number;
    readonly radiusScale: number;
    readonly width: number;
    readonly height: readonly [number, number];
    readonly opacity: number;
  };
  readonly glow: LightStyle & { readonly warningOpacity: number };
  readonly core: LightStyle & { readonly width: number };
  readonly flames: AreaFlameStyle['flames'];
  readonly ribbon: {
    readonly colors: readonly string[];
    readonly turns: number;
    readonly spin: number;
    readonly radiusScale: number;
    readonly height: number;
    readonly width: number;
    readonly opacity: number;
  };
  readonly debris: {
    readonly color: string;
    readonly count: number;
    readonly delaySeconds: number;
    readonly height: number;
    readonly radiusScale: number;
    readonly size: number;
  };
}

export interface BurstLightStyle extends LightStyle {
  /** RGBA sprite URL. Its alpha replaces the procedural light mask. */
  readonly texture?: string;
  readonly ticks: number;
  readonly width: readonly [number, number];
  readonly rotation?: number;
}

export interface FlightWakeStyle extends LightStyle {
  readonly length: number;
  readonly width: number;
  readonly segments: number;
}

interface ContactLightStyle extends BurstLightStyle {
  readonly contactOnly?: true;
  readonly offsetTowardSource?: number;
  readonly afterglow?: BurstLightStyle & { readonly delayTicks: number };
}

export interface BurnFlameStyle {
  readonly ignition: BurstLightStyle;
  readonly ember: LightStyle & { readonly diameter: number; readonly height: number };
  readonly tongues: {
    readonly count: number;
    readonly cycleSeconds: number;
    readonly turnsPerSecond: number;
    readonly radius: number;
    readonly baseHeight: number;
    readonly lift: number;
    readonly width: readonly [number, number];
    readonly height: readonly [number, number];
    readonly tilt: number;
    readonly opacity: number;
  };
}

export type ChargeWindStyle = {
  coreColor: string;
  coreHeight: number;
  coreOffset: number;
  coreWidth: readonly [number, number];
  coreStartsAt?: number;
  wind?: {
    color: string;
    gatherRadius: readonly [number, number];
    releaseRadius: readonly [number, number];
    releaseSeconds: number;
    turns: number;
    arcs: readonly { radius: number; height: number; phase: number }[];
  };
};

/** Arcs that crawl over a charged shell: each jumps into being, fades, and jumps elsewhere. */
export interface BarrierArcStyle {
  readonly color: string;
  readonly count: number;
  /** How many ticks an arc stays before it jumps to a new place. */
  readonly everyTicks: number;
  /** The kinks of one arc, and how far it runs between them as a share of the shell's radius. */
  readonly segments: number;
  readonly step: number;
  readonly width: number;
  readonly opacity: number;
}

/**
 * A guard mark: what shows that a body holds a guard of its own, such as a blade or a shield
 * held up. Thin strokes of light cross in front of the body, where the guard is held, with a
 * glint when it is taken up. It never closes around the body: a shell means an energy barrier
 * (docs/architecture/FX.md).
 */
export interface GuardMarkStyle {
  readonly color: string;
  readonly glintColor: string;
  /** How many strokes cross in front of the body. */
  readonly strokes: number;
  /** How far in front of the body's axis the strokes stand, in metres. */
  readonly radius: number;
  /** Half the angle a stroke spans around the body, in radians. */
  readonly halfAngle: number;
  /** Height of the middle of the mark above the feet, in metres. */
  readonly height: number;
  /** How far a stroke climbs from one end to the other, in metres. Strokes lean both ways. */
  readonly lean: number;
  /** Height between one stroke and the next, in metres. */
  readonly spacing: number;
  /** Width of a stroke at its middle, in metres. It thins to nothing at both ends. */
  readonly width: number;
  readonly opacity: number;
  /** Width of the glint when the guard is taken up, in metres. */
  readonly glintWidth: number;
  /** Ticks at 30 Hz a stroke keeps its brightness before it catches the light anew. */
  readonly shimmerTicks: number;
}

export type BarrierShellShape = 'egg' | 'sphere';

export type BarrierLightStyle = {
  color: string;
  opacity: number;
  rimOpacity: number;
  glintColor: string;
  glintWidth: number;
  glints: readonly Vec3[];
  /** What the shell is made of. Clear glass unless said. */
  surface?: BarrierSurface;
  /** How strongly the surface shows, and how many turns it drifts around the shell a second. */
  surfaceOpacity?: number;
  surfaceTurnsPerSecond?: number;
  /** A charged shell crackles. */
  arcs?: BarrierArcStyle;
  /**
   * The shape of the shell. A sphere takes in the whole body with whatever it carries, however it
   * turns, as the original's shields did. An egg stands close around an upright body. A sphere
   * unless said.
   */
  shell?: BarrierShellShape;
  /** How much wider than the body the shell stands, as a share of the body. The shape's own unless said. */
  shellMargin?: number;
};

/** A mist under a phased combatant. Its width is this many radii of the area the skill hits. */
export interface PhaseAuraStyle extends LightStyle {
  readonly diameterInRadii: number;
  readonly rotationPerTick: number;
}

export interface DecoyStyle {
  skill: Skill;
  allyOpacity: number;
  flash: { color: string; opacity: number; seconds: number; width: readonly [number, number] };
  rim: { color: string; opacity: number; seconds: number };
}

type Interval = readonly [number, number];

export interface SwordStroke {
  readonly name: string;
  /** Stops from the hilt side of the swept blade to its tip. */
  readonly ink: readonly (readonly [position: number, rgb: number, opacity: number])[];
  readonly tail: number;
  readonly extension?: number;
  readonly window?: Interval;
}

/**
 * Crescents a dash cuts round its hero, one after another: each sweeps across in front of the hero
 * on its own tilt, from `start` ticks into the dash for `ticks`, and fades out as it widens.
 */
export interface DashBladesStyle {
  /** How high the blades cut above the feet, in metres. */
  readonly height: number;
  readonly arcs: readonly {
    readonly start: number;
    readonly ticks: number;
    /** Radians the crescent leans about the hero's forward axis; its sign is the way it sweeps. */
    readonly tilt: number;
    readonly radius: number;
    readonly color: string;
  }[];
}

export interface DashRibbonStyle {
  readonly curve: number;
  readonly flare: number;
  readonly trailTicks: number;
  readonly maxLength: number;
  readonly edges: readonly (readonly [number, number, number, number, number])[];
}

export type WeaponImpact = 'blunt' | 'slash' | 'arrow' | 'bullet';

/**
 * The longest an element of each lifetime group may stay, in ticks at 30 Hz. A core is `brief` at
 * most, a secondary element `linger` at most, and nothing outlives the action that made it:
 * the match keeps an action for `action` ticks. tests/content/fx-standard.test.mjs checks every
 * hero's styles against these.
 */
export const fxLifeTicks = { instant: 4, brief: 10, linger: 30, action: 40 } as const;

/**
 * How far ahead of its caster a burst is laid, as ticks of road travel at 30 Hz: 0.6 m on the
 * raid road. In the original Flare W the dome is centred on Flare 70 ms after it appears and
 * then falls behind with the ground.
 */
export const burstLeadTicks = 3;

/** A swung weapon in the original leaves a dry, streaked stroke, not an even band. */
export const defaultTrailRoughness = 0.75;
/**
 * How wide a line that only tells where a range ends is, in metres: the rim of an area, the edge
 * of a field, the outline of a sector. It is the same whatever the size of the range, and thin:
 * it informs, and the effect inside it is what is looked at.
 */
export const rangeLineWidth = 0.03;
/** Rings on the ground are broken the same way, but less: they still mark where a hit reaches. */
export const ringRoughness = 0.5;

/**
 * One band of a spin's trail: an arc the weapon tip sweeps round the hero. Lengths are metres and
 * scale with the tip's distance from the hero where said.
 */
export interface SpinTrailBand {
  /** Distance from the hero's axis, as a share of the tip's. */
  readonly radius: number;
  /** Height below the tip, metres. A lower band stays 0.15 m above the feet. */
  readonly height: number;
  /** Inward width and downward rise of the band at full sweep. */
  readonly width: number;
  readonly rise: number;
  /** How far behind the tip the band starts, radians. */
  readonly lag: number;
  readonly opacity: number;
}

/** The wide trail a spinning weapon leaves around its hero. */
export interface SpinTrailStyle {
  readonly bands: readonly SpinTrailBand[];
  /** How long the swept arc stays, ticks. */
  readonly ticks: number;
  /** The most a band sweeps before its tail fades, radians. */
  readonly sweepLimit: number;
  /**
   * Colours across each band from its inner to its outer edge, evenly spaced: linear RGB from 0
   * to 1 and opacity. The light adds to what is behind it.
   */
  readonly across: readonly (readonly [number, number, number, number])[];
  /** Turns of the brush mask per turn of the spin, and the shift between bands. */
  readonly brushTurns: number;
  readonly brushShift: number;
}

/** The trail that a swung weapon of the hero's own model leaves. */
export interface WeaponTrailStyle {
  /** The bones of the model that carry a weapon. */
  readonly bones: readonly string[];
  /** The bone axis the weapon points along. */
  readonly axis: 'x' | 'z';
  /** Where the trail starts along the weapon, as a share of its length. */
  readonly innerFraction: number;
  readonly ink: 'steel' | 'sunlight';
  /** Skills whose swing leaves the trail. Basic attacks and spins always do. */
  readonly skills?: readonly Skill[];
  /** Action phases that leave the trail. */
  readonly phases?: readonly NonNullable<CombatAction['phase']>[];
  /** The skill whose spin draws a wide trail around the hero instead. */
  readonly spinSkill?: Skill;
  /** The wide trail that spin draws. No trail when absent. */
  readonly spinTrail?: SpinTrailStyle;
  /**
   * The way the model's spin turns, seen from above: 1 clockwise, -1 anticlockwise. What is
   * flung off the spin leans this way. Clockwise unless said.
   */
  readonly spinTurn?: 1 | -1;
  /**
   * How broken the trail's brushwork is: 0 is an even band, 1 is the most streaked and ragged.
   * Defaults to `defaultTrailRoughness`.
   */
  readonly roughness?: number;
}

type Triple = readonly [number, number, number];

/**
 * The nozzles of a jet the model carries, in the space of the bone they ride on, so the flames
 * follow the pose. Model units: the model's own scale applies.
 */
export interface JetMount {
  /** The bone's node name in the model. */
  readonly bone: string;
  /** The way the flames point, in the bone's space. */
  readonly thrust: Triple;
  /** The width of a flame at its nozzle and its length. */
  readonly width: number;
  readonly length: number;
  /** Nozzle centres by skin (`default`, `astronaut`), as the skin's model has them. */
  readonly nozzles: Readonly<Record<string, readonly Triple[]>>;
}

/** Something that stays with the hero through a match. */
export type HeroAttachmentStyle =
  /** A light that circles the hero while its orb lasts. */
  | { readonly kind: 'orbitingOrb'; readonly name: string; readonly color: string }
  /** A flame under the hero while its jump jet fires. */
  | {
      readonly kind: 'jetExhaust';
      readonly name: string;
      readonly color: string;
      /** Where the model's own jet sits. Without it, or on a model without the bone, one flame
       * hangs behind the hero's back. */
      readonly mount?: JetMount;
    }
  /** A dashed ring on the ground, drawn while the hero's range is shown. */
  | {
      readonly kind: 'rangeRing';
      readonly name: string;
      readonly color: string;
      readonly opacity: number;
      readonly radius: number;
    };

/**
 * A see-through copy of what a skill sets down, shown where it would stand while the skill is
 * aimed. The model is one of the hero's `effectModels` for the outfit it wears.
 */
export interface SummonPreviewStyle {
  /** The index of the model in the hero's `effectModels` for its skin. */
  readonly model: number;
  /** The glow while the point can take it. */
  readonly color: string;
  /** The glow where it cannot be set down. The aim guide's warning red when absent. */
  readonly blockedColor?: string;
  /** How much of the body shows through its rim, from 0 to 1. */
  readonly opacity: number;
}

export interface SkillFxProfile {
  /** The see-through model this skill shows where it will be set down while it is aimed. */
  readonly summonPreview?: SummonPreviewStyle;
  /** A light at the muzzle that grows while the shot charges and flashes on release. */
  readonly chargeFlash?: { readonly color: string };
  /** How renderers that draw effects from shared primitives show the shot of this skill. */
  readonly shotDraw?: {
    /** The colour of an arrow, instead of the hero's usual arrow colour. */
    readonly color?: string;
    /** A line that lingers along the flight path, and the wider glow around it. */
    readonly beam?: { readonly color: string; readonly glow: string };
    /**
     * A shot that follows its target is the hero's thrown weapon instead of a ball, tumbling end
     * over end by `spinPerTick` radians a tick; a renderer that cannot draw the weapon draws this
     * block of `color` and `size`.
     */
    readonly block?: { readonly color: string; readonly size: Vec3; readonly spinPerTick: number };
  };
  readonly projectile?: 'arrow' | 'orb' | 'fireball' | 'pellet' | 'slug' | 'hand';
  /** The blade of light this skill throws. It replaces the body of the shot in every renderer. */
  readonly bladeWave?: BladeWaveStyle;
  readonly weaponImpact?: WeaponImpact;
  readonly usesDefaultPeriodicImpact?: true;
  readonly suppressDefaultSpin?: true;
  /** What this skill's spin lays round its caster while it turns. */
  readonly spinField?: SpinFieldStyle;
  /**
   * A burst around its caster is laid on the road a little ahead of them, so that it is around
   * them when it has grown. `ground` lays it exactly where it was cast instead: ground that
   * freezes, a mark that stays behind.
   */
  readonly anchor?: 'ground';
  /**
   * Replaces the arc of a skill that cuts, `slashArcs.cut`, with another of `slashArcs`. `false`
   * draws none. A skill that throws a blade wave has no arc: the blade is its cut.
   */
  readonly slashArc?: SlashArcStyle | false;
  /** Replaces the default speed lines behind what this skill sends flying. `false` draws none. */
  readonly flightLines?: SpeedLineStyle | false;
  /** Replaces the default wake of the skill's dash. `false` draws none. */
  readonly dashWake?: DashWakeStyle | false;
  /** Tints the burst of its kind on whoever this skill hits. `false` draws none. */
  readonly hitBurst?: HitBurstPick | false;
  /** Upright pillars that move out from the caster along the lines it strikes. */
  readonly pillarLanes?: PillarLaneStyle;
  /** What gathers on the caster while this skill winds up. */
  readonly gathering?: GatheringStyle;
  /** Ribbons that wind around the caster while this skill is cast. */
  readonly castAura?: CastAuraStyle;
  /** Replaces the default stray strokes of the skill's burst or spin. `false` draws none. */
  readonly strays?: StrayStrokeStyle | false;
  readonly areaImpactRim?: {
    readonly color: string;
    readonly opacity: number;
    readonly seconds: number;
  };
  readonly groundPulse?: GroundPulseStyle;
  /** The wave that runs out to a field's hit radius on each of its damage pulses. */
  readonly pulseWave?: ShockwaveStyle & { readonly color: string };
  /**
   * Replaces the shockwave of an area hit that has no pulse, pillar or vortex of its own,
   * `shockwaves.rim`, with another of `shockwaves`. `false` draws none.
   */
  readonly shockwave?: ShockwaveStyle | false;
  readonly alliedHealPulse?: GroundPulseStyle & {
    readonly radius: number;
    readonly durationTicks: number;
  };
  readonly contactLight?: ContactLightStyle;
  readonly periodicContactLight?: BurstLightStyle;
  readonly releaseLight?: BurstLightStyle;
  readonly linkEndpoint?: BurstLightStyle;
  readonly chargeWind?: ChargeWindStyle;
  readonly barrier?: BarrierLightStyle;
  readonly orbFlight?: OrbFlightStyle;
  readonly homingFlight?: {
    readonly color: string;
    readonly size: Vec3;
    readonly halo?: LightStyle & { readonly width: number };
  };
  readonly areaFlames?: AreaFlameStyle;
  readonly firePillar?: FirePillarStyle;
  readonly fieldLight?: LightStyle & {
    readonly widthInRadii: number;
    readonly rimOpacity: number;
    /** The colour of the field's rim. The field's own colour unless said: a dark field needs one. */
    readonly rimColor?: string;
  };
  readonly trap?: LightStyle & {
    readonly widthInRadii: number;
    readonly impact: { readonly color: string; readonly opacity: number; readonly seconds: number };
  };
  readonly vortex?: {
    readonly core: string;
    readonly rim: string;
    /**
     * How far the rim colour spreads over the orb: 2.4 unless said, which leaves only the middle
     * in the core colour. Below 1 the rim is a thin edge around a dark orb.
     */
    readonly rimSpread?: number;
    readonly field: string;
    /** How the field is filled and how strongly. A mist at 0.55 unless said. */
    readonly fieldPattern?: LightPattern;
    readonly fieldOpacity?: number;
    readonly innerBoundary: string;
    readonly outerBoundary: string;
    readonly wisp: string;
    readonly wispCount: number;
    readonly cycleSeconds: number;
  };
  /** A mist under a phased combatant: one of `phaseAuras`. */
  readonly phaseAura?: PhaseAuraStyle;
  readonly dashRibbon?: DashRibbonStyle;
  readonly swordStroke?: SwordStroke;
  /** Rolling Shot arrows: the beam from the bow, the splash on the road and the rim of the hit area. */
  readonly airVolley?: {
    readonly beam: LightStyle & { readonly width: number; readonly lingerTicks: number };
    readonly splay: LightStyle & {
      readonly blades: number;
      readonly spread: number;
      readonly width: number;
      readonly height: readonly [number, number];
      readonly ticks: number;
    };
    readonly glow: LightStyle & {
      readonly width: readonly [number, number];
      readonly ticks: number;
    };
    readonly rim: { readonly color: string; readonly opacity: number; readonly seconds: number };
  };
  readonly arrowVolley?: {
    readonly width: number;
    readonly length: number;
    readonly wake: { readonly length: number; readonly width: number; readonly opacity: number };
  };
  readonly arrowRain?: {
    readonly drops: number;
    readonly layouts: number;
    readonly maxRadiusFraction: number;
    readonly angle: number;
    readonly firstLandingSeconds: number;
    readonly lastLandingLeadSeconds: number;
    readonly flightSeconds: Interval;
    readonly lingerSeconds: Interval;
    readonly altitudeMetres: Interval;
    readonly groundHeightMetres: number;
  };
  readonly hammerImpact?: {
    readonly shellColor: string;
    readonly flashColor: string;
    readonly ringColor: string;
    readonly shellSeconds: number;
    readonly flashSeconds: number;
    /** How long the whole impact lasts. */
    readonly groundSeconds: number;
    readonly shellRadiusScale: Interval;
    /** The wave over the ground under the impact: an outer ring and an inner one. */
    readonly ground: ShockwaveStyle;
    readonly shellBands: readonly {
      readonly scale: number;
      readonly lift: number;
      readonly pitch: number;
      readonly roll: number;
    }[];
  };
}

export interface HeroFxProfile {
  /**
   * What hangs about the hero all the time: a few faint wisps that mark who they are. It is kept
   * faint, so it never competes with a skill.
   */
  readonly aura?: AuraWispStyle;
  /** What shows while the hero holds a guard or a damage ward of their own. Nothing when absent. */
  readonly guard?: GuardMarkStyle;
  readonly weaponTrail?: WeaponTrailStyle;
  readonly attachment?: HeroAttachmentStyle;
  /** Cast light colours that replace the shared colour of an attack visual. */
  readonly castColors?: Partial<Record<CombatAttackVisual, string>>;
  /** An orb that floats above the hero, or above the ally the hero warded last. */
  readonly wardOrb?: { readonly color: string; readonly diameter: number; readonly height: number };
  /**
   * Ice the hero keeps and throws: crystals that orbit it, swords that circle its hips while it
   * counters, and the lances its shots that follow their targets fly as.
   */
  readonly ice?: {
    readonly crystals: {
      readonly radiusMetres: number;
      readonly heightMetres: number;
      readonly bobMetres: number;
      readonly turnRadiansPerSecond: number;
      readonly scale: readonly [number, number, number];
      /** How many crystals the hero can hold: each keeps its own place round the orbit. */
      readonly capacity: number;
    };
    readonly counter: {
      readonly hipHeightMetres: number;
      readonly bladeCount: number;
      readonly bladeRadiusMetres: number;
      readonly bladeScale: readonly [number, number, number];
      readonly wakeStartMetres: number;
      readonly wakeLengthMetres: number;
      readonly wakeHalfWidthMetres: number;
      readonly turnRadiansPerSecond: number;
      /** How long a counter lasts, in ticks. */
      readonly durationTicks: number;
    };
    readonly lance: {
      readonly halfLengthMetres: number;
      readonly widthScale: number;
      readonly glintBehindTipMetres: number;
      readonly glintDiameterMetres: number;
      readonly glintPulseMetres: number;
      readonly glintOpacity: number;
      readonly glintColor: string;
    };
  };
  /** The hero draws its own tracking dagger, so that cast has no shared effect. */
  readonly ownTrackingDagger?: true;
  readonly burn?: BurnFlameStyle;
  readonly tint?: string;
  readonly sprite?: string;
  /**
   * The mark over the head of the quarry the hero hunts: an upright light of its `sprite` in
   * `color`, `width` by `height` metres, with a narrow bright line of `core` down its middle.
   */
  readonly quarryMark?: {
    readonly color: string;
    readonly core: string;
    readonly width: number;
    readonly height: number;
    readonly coreWidth: number;
  };
  readonly particles?: 'spiral' | 'vortex' | 'arrows' | 'heavy';
  /** Blades of shadow a dash cuts round its hero in place of the usual wind. */
  readonly dashTrail?: DashBladesStyle;
  readonly suppressDefaultDash?: true;
  readonly basic?: {
    readonly weaponImpact?: WeaponImpact;
    readonly projectileColor?: string;
    readonly projectileSize?: Vec3;
    readonly flightLight?: LightStyle & { readonly width: number };
    readonly flightWake?: FlightWakeStyle;
    readonly releaseLight?: BurstLightStyle;
    readonly contactLight?: ContactLightStyle;
  };
  readonly decoy?: DecoyStyle;
  readonly empoweredStroke?: SwordStroke;
  readonly unboundBlade?: {
    readonly extension: number;
    readonly pulsePerTick: number;
    readonly layers: readonly {
      readonly name: string;
      readonly width: number;
      readonly color: string;
      readonly opacity: number;
      readonly pulse: number;
    }[];
  };
  readonly arrowColors?: ArrowColors;
  readonly skills?: Partial<Record<(typeof skillKeys)[number], SkillFxProfile>>;
  /**
   * Models the hero's effects place in the world, by skin: the part of the outfit id after the
   * hero, or `default` for any other. They load while the match loads, not on the first cast.
   */
  readonly effectModels?: Readonly<Record<string, readonly string[]>>;
  /**
   * Turrets the hero sets down, one model for each slot of `effectModels`: they stand, turn their
   * gun to what they shoot and fire on their own.
   */
  readonly turrets?: TurretStyle;
}

/**
 * How a hero's turrets look. Slots are the order of the hero's `effectModels`. Colours are sRGB
 * hex; sizes are metres.
 */
export interface TurretStyle {
  /** The part of each turret model that turns toward what it shoots: a pattern over part names. */
  readonly gun: string;
  /**
   * Where each slot's gun fires from, by skin as `effectModels`: its height over the ground and how
   * far toward the target from the middle of the turret, measured from each model.
   */
  readonly muzzles: Readonly<Record<string, readonly (readonly [height: number, reach: number])[]>>;
  /** The ring each slot's turret stands in. */
  readonly rings: readonly string[];
  /** How far over the muzzle the turret's health bar stands. */
  readonly meterLift: number;
  readonly meterWidth: number;
  readonly meterThickness: number;
  /** A remote blast: a ring that fades over `ticks`. */
  readonly blast: { readonly color: string; readonly ticks: number; readonly opacity: number };
  /** The flash at the muzzle of each slot as it fires, and the sizes of the first slot's and the others'. */
  readonly flash: { readonly colors: readonly string[]; readonly radii: readonly [number, number] };
  /** The first slot's round: a streak `length` metres long. */
  readonly tracer: { readonly color: string; readonly width: number; readonly length: number };
  /** The second slot's round: a spinning shard of ice, its light and the frost it sheds. */
  readonly shard: {
    readonly color: string;
    readonly opacity: number;
    readonly radius: number;
    readonly light: string;
    readonly dust: string;
    readonly dustOpacity: number;
  };
  /** The third slot's current: a white core in an orange glow, and a light that runs along it. */
  readonly current: {
    readonly core: string;
    readonly glow: string;
    readonly glowOpacity: number;
    readonly light: string;
  };
}

/** The colours of a hero's arrows: skill shots, their trail, basic shots and the ultimate. */
export interface ArrowColors {
  readonly arrow: string;
  readonly trail: string;
  readonly basic: string;
  readonly ultimate: string;
  readonly ultimateWake: string;
  readonly beam: string;
  readonly beamGlow: string;
}

export interface HeroKitFxProfile extends HeroFxProfile {
  readonly tint: string;
  readonly sprite: string;
}
