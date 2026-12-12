import type { PerspectiveLens } from '../camera.ts';
import type { Vec3 } from '../vec3.ts';
import type { Shape } from './frame.ts';
import type { JsonValue } from './json.ts';
import type { GraphicsStrength } from './options.ts';

export type Rgb = readonly [number, number, number];

/** Light and grading values for one graphics strength. */
export interface LightLevels {
  /** Global saturation from -100 to 100. */
  readonly saturation: number;
  readonly contrast: number;
  readonly exposure: number;
  readonly fillIntensity: number;
  readonly sunIntensity: number;
  readonly rimIntensity: number;
  readonly vignetteWeight: number;
  readonly bloomWeight: number;
  readonly toneMapping: boolean;
}

/**
 * The sun and rim directions point the way the light travels; the fill direction points at the
 * sky. Colours are light RGB from 0 to 1.
 */
export interface LightingSpec {
  readonly fill: { readonly direction: Rgb; readonly color: Rgb; readonly ground: Rgb };
  readonly sun: { readonly direction: Rgb; readonly color: Rgb };
  readonly rim: { readonly direction: Rgb; readonly color: Rgb };
  readonly vignette: {
    readonly stretch: number;
    readonly color: readonly [number, number, number, number];
  };
  readonly bloom: { readonly threshold: number; readonly kernel: number; readonly scale: number };
  /** The host picks one with `RenderOptions.grading`. */
  readonly levels: Readonly<Record<GraphicsStrength, LightLevels>>;
}

/** Sun shadows over the world box that holds every caster. */
export interface ShadowSpec {
  readonly min: Vec3;
  readonly max: Vec3;
  readonly mapSize: number;
  readonly frustumPadding: number;
  readonly depthBias: number;
  readonly normalBias: number;
  /** How much light a shadow keeps, from 0 (black) to 1 (none). */
  readonly darkness: number;
  /** A larger box of casters for the strongest graphics strength. */
  readonly enhanced?: { readonly min: Vec3; readonly max: Vec3 };
}

/** Linear fog. The colour is light RGB from 0 to 1; distances are metres from the camera. */
export interface FogSpec {
  readonly color: Rgb;
  readonly start: number;
  readonly end: number;
}

export interface EnvironmentSpec {
  /** sRGB hex. */
  readonly background: string;
  readonly lighting: LightingSpec;
  /** Optional prefiltered radiance map for indirect diffuse and specular light. */
  readonly probe?: { readonly url: string; readonly intensity: number };
  readonly shadow?: ShadowSpec;
  /** A frame moves the distances with `Frame.fog`. */
  readonly fog?: FogSpec;
}

/** Bones a pose layer can be limited to. Patterns are regular expressions over bone names. */
export interface BoneMask {
  readonly pattern: string;
  /** Also take the ancestors of bones matching `of`, for as long as they match `while`. */
  readonly ancestors?: { readonly of: string; readonly while: string };
}

/**
 * Asks a driver to measure a rigid part bound to one bone, such as a weapon in a hand. The part is
 * the vertices bound to the bone alone; the driver reports its edge in `ModelReport.edges`.
 */
export interface EdgeRequest {
  readonly bone: string;
  /** The bone axis the part points along: its tip is the bound vertex farthest along it. */
  readonly axis: 'x' | 'z';
  /**
   * Where the edge starts, as a share of the way from the bone to the tip: the bound vertex nearest
   * that point.
   */
  readonly innerFraction: number;
}

export interface ModelSpec {
  readonly id: string;
  readonly url: string;
  /** Name of the model in engines that import their assets ahead of time. */
  readonly asset: string;
  /** Source units to metres. */
  readonly scale: number;
  /** The source takes to use. Every take of the model when absent. */
  readonly takes?: readonly string[];
  /** Extra clip names by the source take they play, such as `{ run: 'Animation' }`. */
  readonly aliases?: Readonly<Record<string, string>>;
  readonly masks?: Readonly<Record<string, BoneMask>>;
  /** The most nodes that show the model in one frame. One when absent. */
  readonly instances?: number;
  /** A driver-registered step that adjusts the loaded model, such as its materials. */
  readonly finish?: { readonly key: string; readonly params: JsonValue };
  /**
   * The node stands on the file's origin. When absent it stands on the model's lowest point, as
   * an actor stands on its feet; scenery placed in world units keeps its origin.
   */
  readonly keepOrigin?: boolean;
  /** How the model takes part in the sun's shadows. It casts and receives them when absent. */
  readonly shadows?: 'cast' | 'receive' | 'none';
  /** False keeps the model clear of the fog, such as a painted backdrop past the fog's end. */
  readonly fog?: boolean;
  /** Rigid parts to measure, such as the weapons whose swings leave a trail. */
  readonly edges?: readonly EdgeRequest[];
  /**
   * Rigid parts a frame can turn toward a point (`NodeFrame.aims`), such as a turret's gun, by a
   * name of the stage's choosing: a regular expression over the names of the model's parts. The
   * first part that matches turns. It turns about the middle of its front face, set back to the
   * plane of its mount's origin, as a gun turns on its mount.
   */
  readonly aims?: Readonly<Record<string, string>>;
  /**
   * Solid parts the model carries, such as a weapon in a hand, each hung on one of its bones.
   * They move with the pose and do not count toward the model's box.
   */
  readonly parts?: readonly ModelPart[];
  /** Surfaces painted one plain colour in place of the file's material, such as a cape. */
  readonly paints?: readonly ModelPaint[];
}

/**
 * A primitive hung on a bone of a model (`ModelSpec.parts`). `center`, `size` and the turn are in
 * the bone's own space and units and read as a `ShapeDraw` on a `ShapeSocket` reads them. The
 * part is lit by the stage lights.
 */
export interface ModelPart {
  /** The name of the bone or node of the model it hangs on. A model without it shows no part. */
  readonly bone: string;
  readonly shape: Shape;
  readonly center: Vec3;
  readonly size: Vec3;
  readonly yaw: number;
  readonly pitch?: number;
  readonly roll?: number;
  /** sRGB hex. */
  readonly color: string;
  /** How much of its colour the part gives off as its own light, from 0 to 1. 0 when absent. */
  readonly glow?: number;
  /**
   * A metal surface: unless `RenderOptions.metals` is `plain` its highlights take `specular`
   * (sRGB hex) and narrow with `power`, as a classic specular term does; at `reflective` it also
   * mirrors the stage's light probe when the stage has one. A matte part when absent.
   */
  readonly metal?: { readonly specular: string; readonly power: number };
}

/** Every surface of the model's meshes whose name `mesh` (a regular expression) matches. */
export interface ModelPaint {
  readonly mesh: string;
  /** sRGB hex. */
  readonly color: string;
  /** How much of its colour the surface gives off as its own light, from 0 to 1. */
  readonly glow?: number;
}

/**
 * An image an ink can name (`Ink.texture`) to shape a disc or a sprite, such as a particle an
 * artist painted.
 */
export interface TextureSpec {
  readonly id: string;
  readonly url: string;
  /** Name of the image in engines that import their assets ahead of time. */
  readonly asset: string;
  /**
   * Where the image keeps how much of it shows. `luminance`: in its brightness on black, as
   * painted particle sheets do; the ink's colour shows where the image is bright. `alpha`: in its
   * alpha channel; its own colours are multiplied by the ink's.
   */
  readonly mask: 'luminance' | 'alpha';
}

/** A file format of authored effects that a driver may play (`Capabilities.effects`). */
export type EffectFormat = 'effekseer';

/** One file of an authored effect, in a format some engines play. */
export interface EffectFile {
  readonly format: EffectFormat;
  readonly url: string;
  /** Name of the file in engines that import their assets ahead of time. */
  readonly asset: string;
  /** Metres per unit of the file. 1 when absent. */
  readonly scale?: number;
}

/**
 * An authored effect an `EffectDraw` can name: the same effect as files in the formats engines
 * play. A driver that plays none of them, or has not loaded its file, draws the draw's fallback.
 * Experimental: only the FX lab names effects.
 */
export interface EffectSpec {
  readonly id: string;
  readonly files: readonly EffectFile[];
}

/**
 * Ground centred on `center`, or on the origin: `size` along X and along Z, or `length` along Z.
 * Flat at `y`, or raised at each vertex by `heights`.
 */
export interface GroundSpec {
  readonly kind: 'ground';
  readonly id: string;
  readonly center?: { readonly x: number; readonly z: number };
  readonly size: number;
  /** A square of `size` when absent. Vertex colours are for a square. */
  readonly length?: number;
  readonly y: number;
  /** Tiles per side. Vertex colours need `(subdivisions + 1)²` entries. */
  readonly subdivisions: number;
  /** sRGB hex for the whole surface. */
  readonly color?: string;
  /**
   * sRGB red, green and blue from 0 to 1 for each vertex, rows from -Z to +Z and columns from -X
   * to +X.
   */
  readonly vertexColors?: readonly number[];
  /**
   * Height of each vertex above `y`, `(subdivisions + 1)²` of them, rows from -Z to +Z and columns
   * from -X to +X. Flat when absent.
   */
  readonly heights?: readonly number[];
  /** `repeat` is the number of square tiles across `size`. */
  readonly texture?: { readonly url: string; readonly asset: string; readonly repeat: number };
  readonly receiveShadows: boolean;
}

/**
 * Copies of one simple mesh, such as rocks. `size` is the half extent along each axis, and
 * `position` is the centre.
 */
export interface InstancesSpec {
  readonly kind: 'instances';
  readonly id: string;
  readonly mesh: 'rock' | 'box';
  /** sRGB hex. */
  readonly color: string;
  readonly items: readonly {
    readonly position: Vec3;
    readonly yaw: number;
    readonly size: Vec3;
  }[];
}

export type StaticSpec = GroundSpec | InstancesSpec;

/** What a driver prepares before the first frame. */
export interface StageSpec {
  readonly lens: PerspectiveLens;
  readonly environment: EnvironmentSpec;
  readonly models: readonly ModelSpec[];
  readonly statics: readonly StaticSpec[];
  /** Images inks of the frames name. None when absent. */
  readonly textures?: readonly TextureSpec[];
}
