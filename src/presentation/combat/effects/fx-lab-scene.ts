import type {
  Draw,
  Frame,
  NodeFrame,
  ShapeDraw,
} from '@run-and-raid/engine-core/contract/frame.ts';
import type { ModelReport } from '@run-and-raid/engine-core/contract/report.ts';
import type {
  ModelSpec,
  StageSpec,
  TextureSpec,
} from '@run-and-raid/engine-core/contract/stage.ts';
import { clipTable } from '@run-and-raid/engine-core/runtime/clips.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { combatAttackEffect } from '#content/combat/attack-effects.ts';
import type { AuthoredEffect } from '#content/combat/authored-effects.ts';
import type { BurstLightStyle } from '#content/combat/hero-fx/types.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import type { HealthChange, Skill } from '#game/combat/combat-state.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { createActorPoses } from '../../actors/actor-poses.ts';
import { heroModelSpec, type HeroModelSource } from '../../actors/hero-model.ts';
import { screenLighting } from '../../rendering/screen-lighting.ts';
import { authoredEffectDraw } from './authored-effect-draw.ts';
import { sampleBurstLight } from './burst-light.ts';
import { lightSprite } from './draw-kit.ts';
import { effectTexture } from './fx-preload.ts';
import { hitDraws } from './hit-draws.ts';
import { hitKind } from './hit-kind.ts';

/** The model id of the hero who performs in the FX lab. */
export const FX_LAB_HERO = 'hero';

const strikeClips: Readonly<Partial<Record<string, Skill | 'basic'>>> = {
  basic: 'basic',
  pulse: 0,
  bolt: 1,
  field: 2,
  fury: 3,
};
/** The attack a clip of the FX lab plays, whose hit lands on the dummy. */
const fxLabSkill = (clip: string) => strikeClips[clip];

const camera = { eye: { x: 0, y: 2.85, z: -5.4 }, look: { x: 0, y: 1.1, z: 0 } };
const caster = { x: -1.2, y: 0, z: 0 };
/** The hero turns toward the dummy, a little toward the viewer. */
const casterYaw = Math.PI * 0.6;
const dummy = { x: 1.2, y: 0, z: 0 };
/** Where the burst being edited shows, before the caster or the dummy. */
const burstHeight = 1.35;
const burstDepth = -0.45;
const colors = { background: '#121a21', floor: '#141d24', timber: '#4a2e1a', straw: '#966e38' };
/** How far a heavy hit knocks the dummy back, in radians, and over how many ticks it rights itself. */
const knock = { angle: 0.29, ticks: 7 };

/** A dark floor under a sky light, for the hero, the dummy and the effects between them. */
export function fxLabStageSpec(): StageSpec {
  return {
    lens: { fov: 0.8, near: 0.1, far: 100 },
    environment: {
      background: colors.background,
      lighting: screenLighting({ fill: { direction: [-0.3, 1, -0.4], intensity: 1.35 } }),
    },
    models: [],
    statics: [
      {
        kind: 'ground',
        id: 'floor',
        size: 50,
        y: 0,
        subdivisions: 1,
        color: colors.floor,
        receiveShadows: false,
      },
    ],
  };
}

/** The hero's model, at the size of the shared hero rig. */
export const fxLabHeroModel = (hero: HeroId, source: HeroModelSource): ModelSpec =>
  heroModelSpec(FX_LAB_HERO, hero, source, { fitted: false });

/**
 * The image an edited burst draws through. A picture the editor loads keeps its light in its
 * alpha; one of the game's particles is read as the game reads it.
 */
export function fxLabTexture(url: string, id: string): TextureSpec {
  return url.startsWith('data:')
    ? { id, url, asset: 'fx-lab-texture', mask: 'alpha' }
    : effectTexture(url);
}

/** The training dummy: a post with a cross bar and a straw body, tipped back by `tilt`. */
function dummyDraws(tilt: number): ShapeDraw[] {
  const part = (
    shape: ShapeDraw['shape'],
    height: number,
    size: Vec3,
    color: string,
  ): ShapeDraw => ({
    kind: 'shape',
    shape,
    // It tips about its foot, as a struck post does.
    center: {
      x: dummy.x - height * Math.sin(tilt),
      y: dummy.y + height * Math.cos(tilt),
      z: dummy.z,
    },
    size,
    yaw: 0,
    roll: tilt,
    ink: { color, opacity: 1 },
  });
  return [
    part('cylinder', 0.9, { x: 0.15, y: 1.8, z: 0.15 }, colors.timber),
    part('box', 1.22, { x: 1.32, y: 0.12, z: 0.14 }, colors.timber),
    part('sphere', 1.02, { x: 0.62, y: 0.9, z: 0.62 }, colors.straw),
    part('sphere', 1.67, { x: 0.45, y: 0.45, z: 0.45 }, colors.straw),
  ];
}

export interface FxLabMoment {
  readonly hero: HeroId;
  /** What the stage measured of the hero's model, once it has loaded. */
  readonly report: ModelReport | undefined;
  readonly clip: string;
  /** How far into the clip the hero is. */
  readonly motionSeconds: number;
  readonly style: BurstLightStyle;
  /** Ticks since the edited burst began. */
  readonly age: number;
  readonly atCaster: boolean;
  readonly showImpact: boolean;
  /** The id the stage knows the burst's image by, when it has one. */
  readonly texture?: string;
  /**
   * An authored effect in place of the edited burst: the first half sunk into the dummy, so the
   * dummy and the floor hide part of it, and the rest in a row behind. The burst is its fallback.
   */
  readonly authored?: { readonly effect: AuthoredEffect; readonly count: number };
}

/** Where the FX lab shows the index	h copy of an authored effect. */
function authoredPlace(index: number, effect: AuthoredEffect): Vec3 {
  // A hit shows on the dummy's body, its back half behind it; the rest stand on the floor.
  if (index === 0)
    return effect.kind === 'hit'
      ? { x: dummy.x, y: 1, z: dummy.z - 0.3 }
      : { x: dummy.x, y: 0.01, z: dummy.z };
  const column = (index - 1) % 5;
  const row = Math.floor((index - 1) / 5);
  return { x: -3.2 + column * 1.6, y: 0.01, z: 2.2 + row * 1.8 };
}

/** How long a clip of the hero's model lasts, in seconds. 0 when it has none by that name. */
export const fxLabClipSeconds = (report: ModelReport | undefined, clip: string) =>
  clipTable(report?.clips).duration(clip);

/**
 * One moment of the FX lab: the hero posed in its clip, the edited burst before the caster or the
 * dummy, and the hit of the clip's attack landing on the dummy as it lands in a match.
 */
export function fxLabFrame(moment: FxLabMoment): Frame {
  const { hero, report, clip, motionSeconds, style, age, atCaster, showImpact } = moment;
  const nodes: NodeFrame[] = [];
  if (report) {
    const clips = clipTable(report.clips);
    const duration = clips.duration(clip);
    const pose =
      duration > 0
        ? createActorPoses(clips).seek(clip, motionSeconds / duration, 0, false)
        : undefined;
    nodes.push({
      id: 0,
      model: FX_LAB_HERO,
      visible: true,
      position: caster,
      yaw: casterYaw,
      ...(pose && { pose }),
    });
  }
  const draws: Draw[] = [];
  const light = sampleBurstLight(style, age, false);
  const burst = (center: Vec3) =>
    light
      ? lightSprite(center, light.width, light.opacity, light, {
          rotation: light.rotation ?? 0,
          texture: moment.texture,
        })
      : [];
  const { authored } = moment;
  if (!authored)
    draws.push(...burst({ x: atCaster ? caster.x : dummy.x, y: burstHeight, z: burstDepth }));
  else
    for (let index = 0; index < authored.count; index++) {
      const position = authoredPlace(index, authored.effect);
      const draw = authoredEffectDraw({
        effect: authored.effect,
        instance: `fx-lab/${index}`,
        age,
        position,
        yaw: 0,
        fallback: burst({ ...position, y: burstHeight }),
      });
      if (draw) draws.push(draw);
      // A code-drawn ring marks where the effect stands, to check that both meet.
      draws.push({
        kind: 'ring',
        center: position,
        radius: 0.25,
        thickness: 0.03,
        ink: { color: '#ffffff', opacity: 0.9 },
      });
    }
  const skill = fxLabSkill(clip);
  const hit: HealthChange | undefined =
    showImpact && report && skill !== undefined
      ? {
          visual: combatAttackEffect(hero, skill).visual,
          skill,
          impact: 'heavy',
          tick: 0,
          from: 0,
          target: 1,
          amount: -25,
          elevation: 0,
          x: dummy.x,
          z: dummy.z,
        }
      : undefined;
  const tilt =
    hit && hitKind(hit, hero) && age >= 0 ? -knock.angle * Math.max(0, 1 - age / knock.ticks) : 0;
  draws.push(...dummyDraws(tilt));
  // Only what the hit effects read of the two who meet: who they are, their side and where they stand.
  const combatants = [
    { hero, team: 0, heroView: {}, x: caster.x, z: caster.z },
    { hero: 'rend', team: 1, heroView: {}, x: dummy.x, z: dummy.z },
  ] as unknown as CombatView['combatants'];
  draws.push(
    ...hitDraws({
      view: {
        tick: age,
        result: null,
        combatants,
        healthChanges: hit ? [hit] : [],
        actions: [],
        areaImpacts: [],
        endedProjectiles: [],
        healingFlights: [],
        homingShots: [],
        knockouts: [],
        projectiles: [],
      },
      subtick: 0,
      positions: combatants,
      height: () => 0,
      camera,
      reducedMotion: false,
    }),
  );
  return { camera, nodes, draws };
}
