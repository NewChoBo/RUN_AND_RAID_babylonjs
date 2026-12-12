import type { CameraPose } from '../camera.ts';
import type { LightPattern } from '../fx.ts';
import type { BarrierSurface } from '../runtime/barrier-mask.ts';
import type { Vec3 } from '../vec3.ts';

/**
 * One clip sampled onto a model. Layers apply in order: each blends over the pose so far with its
 * `weight`, on the bones of its `mask` or on every bone.
 */
export interface PoseLayer {
  readonly clip: string;
  readonly seconds: number;
  readonly loop: boolean;
  readonly weight: number;
  /** A bone mask declared by the model's `ModelSpec`. Absent means the whole body. */
  readonly mask?: string;
}

/** One model instance for this frame. Distances are metres and angles are radians. */
export interface NodeFrame {
  readonly id: number;
  /** The `ModelSpec.id` this node shows. */
  readonly model: string;
  readonly visible: boolean;
  readonly position: Vec3;
  readonly yaw: number;
  readonly pitch?: number;
  readonly roll?: number;
  /** Uniform scale of the node about its origin, after the model's own. 1 when absent. */
  readonly scale?: number;
  readonly pose?: readonly PoseLayer[];
  /** sRGB hex multiplied into the model's surface colours. */
  readonly tint?: string;
  readonly opacity?: number;
  /**
   * Paints the model's surfaces toward `color` (sRGB hex) by `amount` from 0 to 1, as a struck
   * body flashes white or a part glows.
   */
  readonly flash?: { readonly color: string; readonly amount: number };
  /**
   * Shifts every texture of the model by this many repeats along U and V, as water flows. V runs
   * down the image, as in glTF.
   */
  readonly textureOffset?: { readonly u: number; readonly v: number };
  /**
   * Turns parts of the model toward world points after the pose, such as a turret's gun at what
   * it shoots. A part no aim names stays as the pose left it.
   */
  readonly aims?: readonly PartAim[];
}

/**
 * Points a rigid part of a node's model at a world point. The part turns on its mount, left and
 * right about the mount's upright axis and then up and down, so that its forward axis (the
 * model's +Z as it was loaded) meets `target`. A driver that cannot turn parts leaves it posed.
 */
export interface PartAim {
  /** A key of the model's `ModelSpec.aims`. */
  readonly part: string;
  readonly target: Vec3;
}

export interface Ink {
  /** sRGB hex. Drivers convert to their working colour space. */
  readonly color: string;
  readonly opacity: number;
  /**
   * A light mask from `runtime/light-mask.ts` that shapes a disc or a sprite. A patterned disc
   * fills the square around its radius. Other draws ignore it.
   */
  readonly pattern?: LightPattern;
  /**
   * How broken up the pattern's edge is, from 0 to 1. On a ring with a `thickness` it brushes
   * the band on as one dry stroke around the circle (`runtime/brush-mask.ts`).
   */
  readonly roughness?: number;
  readonly blend?: 'normal' | 'add';
  /**
   * A `TextureSpec.id` the stage or its warm listed, whose image shapes a disc or a sprite in
   * place of `pattern`, lit in the ink's colour. A driver that has not loaded it draws the
   * `pattern`, or a plain shape without one. Other draws ignore it.
   */
  readonly texture?: string;
}

export type Shape = 'box' | 'sphere' | 'cylinder' | 'cone' | 'dome' | 'octahedron';

/**
 * How a shape takes light. `lit` is shaded by the stage lights. `flat` shows its ink as it is and
 * never hides what is behind it. `shell` is a flat surface that is brightest at its outline and
 * nearly clear where it faces the viewer. A `BarrierSurface` (`facets`, `ripple`, `crackle`) is a
 * skin of light patterned by `runtime/barrier-mask.ts`: its U runs once around the shape's upright
 * axis, so turning the shape by `yaw` drifts the pattern around it.
 */
export type ShapeSurface = 'lit' | 'flat' | 'shell' | BarrierSurface;

/** Coloured edges of a bar, such as a protection or a damage reduction. sRGB hex. */
export interface BarAccents {
  readonly top?: string;
  /** Stacked upward from the bottom edge. */
  readonly bottom?: readonly string[];
}

/**
 * A flat ring on the ground. Without `thickness` it is the thinnest line the driver draws. A band
 * whose ink has a `roughness` is brushed on: the stroke runs once around the circle.
 */
export interface RingDraw {
  readonly kind: 'ring';
  readonly center: Vec3;
  readonly radius: number;
  readonly thickness?: number;
  readonly ink: Ink;
}

export interface DiscDraw {
  readonly kind: 'disc';
  readonly center: Vec3;
  readonly radius: number;
  readonly ink: Ink;
  /**
   * Turns a patterned disc about the upright axis, from +Z toward +X, as a field of light turns
   * or sways. 0 when absent.
   */
  readonly yaw?: number;
}

/** A filled ground wedge from `center`, `halfAngle` to each side of `yaw`. */
export interface SectorDraw {
  readonly kind: 'sector';
  readonly center: Vec3;
  readonly yaw: number;
  readonly halfAngle: number;
  readonly radius: number;
  readonly ink: Ink;
}

/**
 * A line through world points. A `width` of zero is the thinnest line the driver draws; a wider
 * line lies flat, spread sideways along the ground.
 */
export interface PolylineDraw {
  readonly kind: 'polyline';
  readonly points: readonly Vec3[];
  /** Optional vector from each centre point to the positive edge of a shaped ribbon. */
  readonly offsets?: readonly Vec3[];
  readonly closed: boolean;
  readonly width: number;
  readonly ink: Ink;
}

/**
 * A solid primitive. `size` is its full extent along each axis before it turns. It turns like a
 * node: `roll` about its forward axis, then `pitch` tipping its top forward, then `yaw`.
 */
export interface ShapeDraw {
  readonly kind: 'shape';
  readonly shape: Shape;
  readonly center: Vec3;
  readonly size: Vec3;
  readonly yaw: number;
  readonly pitch?: number;
  readonly roll?: number;
  /** `lit` when absent. */
  readonly surface?: ShapeSurface;
  readonly ink: Ink;
  /**
   * Hangs the shape on a bone of a node's model, so it moves with the pose: `center`, `size` and
   * the turn are then in the bone's own space and units. A driver that cannot reach the bone leaves
   * the shape out.
   */
  readonly socket?: ShapeSocket;
}

/** A bone of the model a node shows, by the bone's name. */
export interface ShapeSocket {
  readonly node: number;
  readonly bone: string;
}

/** A quad that faces the camera, centred on `center`. `rotation` turns it in the screen plane. */
export interface SpriteDraw {
  readonly kind: 'sprite';
  readonly center: Vec3;
  readonly width: number;
  readonly height: number;
  readonly rotation: number;
  readonly ink: Ink;
}

/** A straight streak of light between two points, `width` across. */
export interface BeamDraw {
  readonly kind: 'beam';
  readonly from: Vec3;
  readonly to: Vec3;
  readonly width: number;
  readonly ink: Ink;
}

/** A health meter that faces the camera, centred on `anchor`. */
export interface BarDraw {
  readonly kind: 'bar';
  readonly anchor: Vec3;
  readonly width: number;
  readonly thickness: number;
  readonly hp: number;
  readonly barrier: number;
  readonly max: number;
  readonly ally: boolean;
  /** Health per division mark. No marks when absent. */
  readonly segment?: number;
  /**
   * Health the bar showed a moment ago, above `hp`. The part it has just lost is drawn white,
   * after the barrier, until it drains away.
   */
  readonly trail?: number;
  readonly accents?: BarAccents;
}

/** A ground mark under an actor, normally used when there is no shadow map. */
export interface BlobDraw {
  readonly kind: 'blob';
  readonly center: Vec3;
  readonly radius: number;
  readonly ink: Ink;
  /** Fraction of the ink opacity to use for close contact alongside a shadow map. */
  readonly contact?: number;
}

/**
 * A sheet laid over the ground of a grid, darker in some cells than others, such as the fog of
 * war. A corner of the sheet stands over each cell centre, a little above the ground there, and
 * takes the cell's `shade` of `color`; the sheet climbs where the ground steps up. It is drawn
 * before every other see-through draw, so effects on seen ground show over it, and is never hidden
 * by far ground behind it.
 */
export interface VeilDraw {
  readonly kind: 'veil';
  /** Cell (c, r) has its centre at (minX + (c + 0.5) * cell, minZ + (r + 0.5) * cell). */
  readonly minX: number;
  readonly minZ: number;
  readonly cell: number;
  readonly columns: number;
  readonly rows: number;
  /** sRGB hex. */
  readonly color: string;
  /**
   * Ground height at each cell centre, index r * columns + c (rows from -Z to +Z). A driver may
   * keep the sheet it built while the same array comes back.
   */
  readonly heights: ArrayLike<number>;
  /** How dark each cell is, from 0 (clear) to 1 (`color`), same index. */
  readonly shade: ArrayLike<number>;
  /** Rises each time `shade` changes. A driver may upload `shade` again only then. */
  readonly version: number;
}

/**
 * One cross-section of a trail: a line from its inner edge to its outer edge, in world space.
 */
export interface TrailRow {
  readonly inner: Vec3;
  readonly outer: Vec3;
  /** How much of the edge colours shows here, from 0 to 1, before `innerOpacity` and `outerOpacity`. */
  readonly alpha: number;
  /**
   * Where this cross-section lies along the brush stroke, in repeats of the brush mask. A row keeps
   * the value it was laid with, so the brush streaks stay where they were painted.
   */
  readonly along: number;
}

/**
 * The live first cross-section of a trail: two points in the space of a bone of a node's model,
 * placed where the driver poses that bone in this frame. It touches what leaves the trail, such as
 * a blade, without the frame of lag that world rows measured from an earlier frame carry.
 */
export interface TrailHead {
  readonly socket: ShapeSocket;
  /** The inner and outer edge in the bone's own space and units. */
  readonly inner: Vec3;
  readonly outer: Vec3;
  /** As a `TrailRow`'s. */
  readonly alpha: number;
  readonly along: number;
}

/**
 * A ribbon of light left behind by something that moves, such as a swung weapon: a strip through
 * `rows`, newest first, with `head` before them when the driver can reach its bone. Colours run
 * across the strip from `innerColor` to `outerColor` and are unlit; a brush mask at `roughness`
 * (`runtime/brush-mask.ts`) breaks the strip up, with U along the stroke (`TrailRow.along`) and
 * V across it. A driver that cannot reach the head's bone draws the rows alone.
 */
export interface TrailDraw {
  readonly kind: 'trail';
  readonly rows: readonly TrailRow[];
  readonly head?: TrailHead;
  /** sRGB hex at the inner edge. */
  readonly innerColor: string;
  /** sRGB hex at the outer edge. */
  readonly outerColor: string;
  /** Opacity at the inner edge, multiplied by each row's `alpha`. */
  readonly innerOpacity: number;
  /** Opacity at the outer edge, multiplied by each row's `alpha`. */
  readonly outerOpacity: number;
  /** How broken the brush mask is, from 0 (an even band) to 1. */
  readonly roughness: number;
  /**
   * A colour ramp across the strip, from the inner edge to the outer edge, multiplied into the
   * edge colours. A strip with a ramp adds its light to what is behind it; one without blends over
   * it. `rgba` holds `width` pixels of four bytes. The ramp a `key` names never changes, so a
   * driver may keep what it made of it.
   */
  readonly ramp?: {
    readonly key: string;
    readonly width: number;
    readonly rgba: ArrayLike<number>;
  };
}

/** A run of words in one colour, inside a line of a label. */
export interface LabelSpan {
  readonly text: string;
  /** sRGB hex. */
  readonly color: string;
}

/**
 * Words that face the camera, such as the names of a combatant's statuses. Each line lays its
 * spans left to right, about half its height apart, centred on `anchor`; the lines stack upward
 * from the first. Letters are bold and unlit, outlined in `outline` when it is given. `anchor` is the bottom middle of the first line, whose box is `size` metres tall with
 * the letters standing a quarter of it above its bottom.
 */
export interface LabelDraw {
  readonly kind: 'label';
  readonly anchor: Vec3;
  /** The height of a line in metres. Letters are about four fifths of it. */
  readonly size: number;
  readonly lines: readonly (readonly LabelSpan[])[];
  /** sRGB hex of a dark edge round each letter. None when absent. */
  readonly outline?: string;
}

/**
 * An authored effect (`EffectSpec`) at a moment of its own timeline. The frame builder keeps the
 * time: `frame` counts 60ths of a second since this playing began, and `seed` fixes its randomness,
 * so the same moment looks the same however it was reached. A driver that cannot play the effect
 * draws `fallback` instead, as does one whose file has not loaded or failed. Experimental: only the
 * FX lab draws it, and wire messages carry the fallback alone.
 */
export interface EffectDraw {
  readonly kind: 'effect';
  /** An `EffectSpec.id` the stage's warm listed. */
  readonly effect: string;
  /** Names this one playing across frames, such as an event and its target. */
  readonly instance: string;
  /** 60ths of a second since the playing began. */
  readonly frame: number;
  readonly seed: number;
  readonly position: Vec3;
  /** Turns like a node: `roll`, then `pitch`, then `yaw` from +Z toward +X. */
  readonly yaw: number;
  readonly pitch?: number;
  readonly roll?: number;
  /** Uniform scale after the file's own. 1 when absent. */
  readonly scale?: number;
  /** sRGB hex and opacity multiplied into every particle. */
  readonly tint?: { readonly color: string; readonly opacity: number };
  /** What shows where the effect cannot be played. Never itself an effect. */
  readonly fallback: readonly PlainDraw[];
}

/** Every draw but an effect: what every driver draws. */
export type PlainDraw =
  | RingDraw
  | DiscDraw
  | SectorDraw
  | PolylineDraw
  | ShapeDraw
  | SpriteDraw
  | BeamDraw
  | BarDraw
  | BlobDraw
  | VeilDraw
  | TrailDraw
  | LabelDraw;

export type Draw = EffectDraw | PlainDraw;

/** How far a static of the stage has moved this frame from where the stage put it. */
export interface StaticFrame {
  /** A `StaticSpec.id`. */
  readonly id: string;
  readonly offset: Vec3;
}

/**
 * Everything a driver draws for one rendered frame. A frame is a full snapshot: a driver never
 * needs an earlier frame to draw this one.
 */
export interface Frame {
  readonly camera: CameraPose;
  readonly nodes: readonly NodeFrame[];
  readonly draws: readonly Draw[];
  /** Statics that moved. One a frame leaves out is where the stage put it. */
  readonly statics?: readonly StaticFrame[];
  /** Fog distances for this frame, in place of the stage's. */
  readonly fog?: { readonly start: number; readonly end: number };
}
