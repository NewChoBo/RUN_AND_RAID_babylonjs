import type { CameraPose } from '@run-and-raid/engine-core/camera.ts';
import type { Draw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { RAID_IMPACT_FEEDBACK } from '#content/raid/battle/impact-feedback.ts';
import {
  trainingEffectLabel,
  trainingEffectTiming,
  trainingExhibitHeroes,
  trainingExhibitLabelRange,
  trainingExhibits,
  trainingMistArt,
  trainingMistIconArt as iconArt,
  type TrainingEffect,
} from '#content/raid/training/training-effects.ts';
import { heroFx } from '#content/combat/hero-fx/catalog.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatantView, CombatPoint, HealthChange } from '#game/combat/combat-state.ts';
import { combatantHeight } from '#game/combat/combatant-height.ts';
import { CombatEffectKind } from '#game/combat/effect-kind.ts';
import { displacedPosition } from '#game/combat/movement/displacement.ts';
import { heroKit } from '#game/heroes/hero-id.ts';
import { raidGroundPointAfter, raidRoadTravel } from '#game/raid/movement/runner-motion.ts';
import { RAID_HZ } from '#game/raid/raid-rules.ts';
import type { RaidView } from '#game/raid/raid-view.ts';
import type { CombatEffectScene } from '../../combat/effects/combat-effect-draws.ts';
import { cameraPlane, lightSprite } from '../../combat/effects/draw-kit.ts';
import { hitDraws } from '../../combat/effects/hit-draws.ts';
import { barrierShellDraws } from '../../combat/effects/status/barrier-shell-draws.ts';
import { burnDraws } from '../../combat/effects/status/burn-draws.ts';
import { healingDraws } from '../../combat/effects/status/healing.ts';
import { iceDraws } from '../../combat/effects/status/ice-draws.ts';
import {
  hasStatusLabel,
  statusGlyphs,
  statusMarkDraws,
  strokeRibbon,
  type GlyphStroke,
  type StatusName,
} from '../../combat/effects/status/status-marks.ts';
import { trainingDummy, trainingDummyDraws } from './training-dummy.ts';

type Exhibit = (typeof trainingExhibits)[number];
const {
  loopTicks,
  activeTicks: effectTicks,
  mistRiseTicks,
  mistFadeTicks,
  slowPercent,
} = trainingEffectTiming;

/** The glyph each exhibit's icons show: a status's own mark, or one drawn for the exhibit. */
const glyphs = {
  ...statusGlyphs,
  [CombatEffectKind.Stun]: [
    Array.from({ length: 11 }, (_, i) => {
      const angle = (i * Math.PI) / 5;
      const radius = i % 2 ? 0.11 : 0.24;
      return [radius * Math.sin(angle), radius * Math.cos(angle)] as const;
    }),
  ],
  [CombatEffectKind.Slow]: [
    [
      [-0.17, 0.12],
      [0, 0],
      [0.17, 0.12],
    ],
    [
      [-0.17, -0.04],
      [0, -0.16],
      [0.17, -0.04],
    ],
  ],
  [CombatEffectKind.Burn]: [
    [
      [-0.1, -0.19],
      [-0.18, -0.08],
      [-0.14, 0.07],
      [-0.07, 0],
      [0.04, 0.24],
      [0.14, 0.09],
      [0.18, -0.08],
      [0.09, -0.19],
      [-0.1, -0.19],
    ],
  ],
  [CombatEffectKind.Poison]: [
    [
      [0, 0.22],
      [0.15, 0.01],
      [0.12, -0.13],
      [0, -0.19],
      [-0.12, -0.13],
      [-0.15, 0.01],
      [0, 0.22],
    ],
  ],
  [CombatEffectKind.KnockUp]: [
    [
      [-0.17, -0.12],
      [0, 0],
      [0.17, -0.12],
    ],
    [
      [-0.17, 0.04],
      [0, 0.16],
      [0.17, 0.04],
    ],
  ],
  [CombatEffectKind.Push]: [
    [
      [-0.23, 0],
      [0.21, 0],
    ],
    [
      [0.08, 0.12],
      [0.22, 0],
      [0.08, -0.12],
    ],
  ],
  [CombatEffectKind.Pull]: [
    [
      [-0.22, 0],
      [0.22, 0],
    ],
    [
      [-0.08, 0.12],
      [-0.22, 0],
      [-0.08, -0.12],
    ],
  ],
  [CombatEffectKind.Barrier]: [
    [
      [0, 0.22],
      [0.18, 0.13],
      [0.15, -0.08],
      [0, -0.22],
      [-0.15, -0.08],
      [-0.18, 0.13],
      [0, 0.22],
    ],
  ],
  [CombatEffectKind.Counter]: [
    [
      [-0.19, 0.02],
      [-0.07, -0.12],
      [0.18, 0.16],
    ],
    [
      [-0.04, -0.17],
      [0.21, 0.11],
    ],
  ],
  [CombatEffectKind.Lifesteal]: [
    [
      [-0.2, 0],
      [0.2, 0],
    ],
    [
      [0, -0.2],
      [0, 0.2],
    ],
  ],
} satisfies Record<TrainingEffect, readonly GlyphStroke[]>;

/** How many metres one unit of a glyph spans on an icon, for each metre the icon is wide. */
const glyphScale = 1.65;
/** The dark edge and the light middle of an icon's strokes, in glyph units. */
const iconStroke = { outline: 0.068, outlineColor: '#211b29', middle: 0.033 } as const;
/** How far an icon's middle stroke is lightened from the exhibit's mist toward white. */
const iconLighten = 0.6;
/** The words over an exhibit. */
const label = { size: 0.3, color: '#fff1c1', outline: '#292319', lift: 0.97 } as const;

/** Mix two `#rrggbb` colours, `share` of the way from `from` to `to`. */
function mix(from: string, to: string, share: number) {
  const channel = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16);
  return (
    '#' +
    [1, 3, 5]
      .map((at) =>
        Math.round(channel(from, at) + (channel(to, at) - channel(from, at)) * share)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

/** An exhibit's stand-in, which the shared effects read and which never enters the match. */
function sampleRunner(
  template: CombatantView,
  exhibit: Exhibit,
  slot: number,
  tick: number,
  age: number,
): CombatantView {
  const activeTicks = Math.max(0, effectTicks - age);
  const { effect, x, z } = exhibit;
  const jumping = effect === CombatEffectKind.KnockUp ? Math.max(0, RAID_HZ - age) : 0;
  const hero = trainingExhibitHeroes[effect] ?? template.hero;
  const counter = effect === CombatEffectKind.Counter && activeTicks > 0;
  const counterTicks = heroFx(heroKit(hero)).ice?.counter.durationTicks ?? effectTicks;
  return {
    ...template,
    slot,
    team: 0,
    hero,
    x,
    z,
    hp: 100,
    respawn: 0,
    dash: null,
    leap: null,
    air: null,
    jumping,
    launchDuration: jumping ? RAID_HZ : 0,
    launchFromHeight: 0,
    displacement: undefined,
    stunned: effect === CombatEffectKind.Stun ? activeTicks : 0,
    staggered: 0,
    silenced: effect === CombatEffectKind.Silence ? activeTicks : 0,
    confused: effect === CombatEffectKind.Confuse ? activeTicks : 0,
    slows:
      effect === CombatEffectKind.Slow && activeTicks
        ? [{ percent: slowPercent, ticks: activeTicks, delay: 0 }]
        : [],
    hasteTicks: 0,
    hastePercent: 0,
    taunt:
      effect === CombatEffectKind.Taunt && activeTicks
        ? { from: slot, until: tick + activeTicks }
        : null,
    blindUntil: effect === CombatEffectKind.Blind ? tick + activeTicks : 0,
    heroView: {
      ...(effect === CombatEffectKind.Frostbite &&
        activeTicks && { frostbiteUntil: new Map([[slot, tick + activeTicks]]) }),
      ...(effect === CombatEffectKind.Burn &&
        activeTicks && {
          burns: [{ target: slot, started: tick - age, next: tick + RAID_HZ - (age % RAID_HZ) }],
        }),
      ...(effect === CombatEffectKind.Poison && activeTicks && { poison: { target: slot } }),
      // The swords circle from the start of the exhibit's loop and leave with its effect.
      ...(counter && { iceBladesUntil: tick - age + Math.min(counterTicks, effectTicks) }),
    },
  };
}

/** Where an exhibit's stand-in stands: one pushed or pulled slides out and back. */
function samplePosition(exhibit: Exhibit, runner: CombatantView, age: number, subtick: number) {
  const { effect, x, z } = exhibit;
  if (effect !== CombatEffectKind.Push && effect !== CombatEffectKind.Pull) return { x, z };
  const distance = Math.sign(x) * (effect === CombatEffectKind.Push ? 2.25 : -2.25);
  if (age >= effectTicks) {
    const t = (age + subtick - effectTicks) / (loopTicks - effectTicks);
    const remaining = 1 - t * t * (3 - 2 * t);
    return { x: x + distance * remaining, z };
  }
  const ticks = RAID_IMPACT_FEEDBACK.displacementTicks;
  if (age >= ticks) return { x: x + distance, z };
  return displacedPosition(
    { x: x + distance, z },
    { ...runner, displacement: { x: -distance, z: 0, remaining: ticks - age, from: runner.slot } },
    subtick,
  );
}

/** The mist that rises round an exhibit while its effect lasts, in the exhibit's colour. */
function mistDraws(
  exhibit: Exhibit,
  point: CombatPoint,
  floor: number,
  age: number,
  still: boolean,
) {
  const rise = Math.min(1, age / mistRiseTicks);
  const fade = 1 - Math.max(0, age - effectTicks) / mistFadeTicks;
  if (rise <= 0 || fade <= 0) return [];
  const art = trainingMistArt;
  const opacity = art.opacity * rise * fade ** 2;
  const draws: Draw[] = [];
  for (let i = 0; i < art.layers; i++) {
    const angle =
      (still ? 0 : (age / RAID_HZ) * art.driftRadiansPerSecond) + (i * Math.PI * 2) / art.layers;
    const spread = art.spreadMetres + art.spreadStepMetres * i;
    draws.push(
      ...lightSprite(
        {
          x: point.x + spread * Math.cos(angle),
          y:
            floor +
            art.heightMetres +
            art.heightStepMetres * i +
            art.bobMetres * Math.sin(angle * 2),
          z: point.z + spread * Math.sin(angle),
        },
        art.diameterMetres + art.diameterStepMetres * i,
        opacity * (1 - art.opacityStep * i),
        { color: exhibit.mist, pattern: 'mist' },
      ),
    );
  }
  return draws;
}

/**
 * The icons of an exhibit's effect that pop out of its mist in bursts, drift outward and rise as
 * they fade: the effect's glyph in a light stroke with a dark edge, facing the camera.
 */
function iconDraws(
  exhibit: Exhibit,
  point: CombatPoint,
  floor: number,
  age: number,
  still: boolean,
  plane: ReturnType<typeof cameraPlane>,
) {
  const draws: Draw[] = [];
  const burst = Math.floor((age - iconArt.firstTick) / iconArt.intervalTicks);
  if (burst < 0) return draws;
  const start = iconArt.firstTick + burst * iconArt.intervalTicks;
  const middleColor = mix(exhibit.mist, '#ffffff', iconLighten);
  for (let index = 0; index < iconArt.count; index++) {
    const spawn = start + index * iconArt.staggerTicks;
    const elapsed = age - spawn;
    if (spawn >= effectTicks || elapsed <= 0 || elapsed >= iconArt.lifetimeTicks) continue;
    const progress = elapsed / iconArt.lifetimeTicks;
    const pop = Math.min(1, elapsed / iconArt.popTicks);
    const angle = -0.6 + (index * 2 * Math.PI) / iconArt.count + (still ? 0 : burst * 1.4);
    const spread = iconArt.radiusMetres + (still ? 0 : iconArt.driftMetres * progress);
    const lift = still ? 0.28 : iconArt.riseMetres * (1 - (1 - progress) ** 1.4);
    const scale = still ? 1 : 0.58 + 0.42 * pop + 0.32 * Math.sin(Math.PI * pop);
    const fade = Math.min(1, (iconArt.lifetimeTicks - elapsed) / iconArt.fadeTicks);
    const opacity = iconArt.opacity * Math.min(1, pop * 2) * fade;
    if (opacity <= 0) continue;
    const middle: Vec3 = {
      x: point.x + spread * Math.cos(angle),
      y: floor + iconArt.heightMetres + lift,
      z: point.z + spread * Math.sin(angle),
    };
    const metres = glyphScale * iconArt.diameterMetres * scale;
    const place = ([u, v]: readonly [number, number]): Vec3 => ({
      x: middle.x + (plane.right.x * u + plane.rise.x * v) * metres,
      y: middle.y + (plane.right.y * u + plane.rise.y * v) * metres,
      z: middle.z + (plane.right.z * u + plane.rise.z * v) * metres,
    });
    const strokes = glyphs[exhibit.effect];
    for (const stroke of strokes)
      draws.push(strokeRibbon(stroke, place, iconStroke.outlineColor, iconStroke.outline, opacity));
    for (const stroke of strokes)
      draws.push(strokeRibbon(stroke, place, middleColor, iconStroke.middle, opacity));
  }
  return draws;
}

/** What the training ground is drawn from in a frame. */
export interface TrainingGalleryScene {
  readonly view: RaidView;
  /** Where the camera follows, which the exhibits' names fade with. */
  readonly viewer: CombatPoint;
  readonly subtick: number;
  readonly camera: CameraPose;
  readonly reducedMotion: boolean;
  /** The words a status is named by over an exhibit. No names when absent. */
  statusName?(name: StatusName): string;
}

/**
 * The exhibits of the training ground, every frame of a match that has one: a dummy for each
 * effect a combatant can suffer, named over its head, that takes it on a loop with the hit, the
 * marks and the rest of the effect every stage draws, a mist of the effect's colour and icons of
 * it popping out. The stand-ins the effects read keep their identity between frames, so what
 * spreads or lingers on them carries on.
 */
export function createTrainingGallery() {
  const runners: CombatantView[] = [];
  const positions: CombatPoint[] = [];
  return (scene: TrainingGalleryScene): Draw[] => {
    const { view, viewer, subtick, reducedMotion: still } = scene;
    const dummySlot = view.training?.dummySlot;
    const template = dummySlot === undefined ? undefined : view.combatants[dummySlot];
    if (!template) return [];
    const draws: Draw[] = [];
    const healthChanges: HealthChange[] = [];
    const plane = cameraPlane(scene.camera);
    const { full, fadeOut } = trainingExhibitLabelRange;
    for (const [slot, exhibit] of trainingExhibits.entries()) {
      const age = (view.tick + exhibit.phaseOffset) % loopTicks;
      const sampled = sampleRunner(template, exhibit, slot, view.tick, age);
      const runner = (runners[slot] = Object.assign(runners[slot] ?? sampled, sampled));
      const point = (positions[slot] = samplePosition(exhibit, runner, age, subtick));
      const elevation = combatantHeight(runner, subtick);
      draws.push(...trainingDummyDraws(point, elevation, age / RAID_HZ, still));
      // The name shows within reach of the camera, and gives way to a status's own name.
      const near = (fadeOut - Math.abs(exhibit.z - viewer.z)) / (fadeOut - full) > 0.5;
      if (near && (!hasStatusLabel(exhibit.effect) || age >= effectTicks))
        draws.push({
          kind: 'label',
          anchor: {
            x: point.x,
            y: trainingDummy.barHeight + label.lift + elevation,
            z: point.z,
          },
          size: label.size,
          lines: [[{ text: trainingEffectLabel(exhibit.effect), color: label.color }]],
          outline: label.outline,
        });
      draws.push(...mistDraws(exhibit, point, elevation, age + subtick, still));
      draws.push(...iconDraws(exhibit, point, elevation, age + subtick, still, plane));
      if (exhibit.effect === CombatEffectKind.Barrier && age < effectTicks)
        draws.push(
          ...barrierShellDraws(
            [
              {
                at: { x: point.x, y: elevation, z: point.z },
                facing: 0,
                vitals: { invulnerable: false, barrier: 1 },
                scale: 1.2,
              },
            ],
            (view.tick + subtick) / RAID_HZ,
          ),
        );
      if (age < effectTicks) {
        const recovery = exhibit.effect === CombatEffectKind.Lifesteal;
        const blocked = exhibit.effect === CombatEffectKind.Barrier;
        healthChanges.push({
          from: slot,
          target: slot,
          tick: view.tick - age,
          visual: exhibit.visual,
          amount: recovery ? 1 : blocked ? 0 : -1,
          ...(blocked && { absorbed: 1 }),
          x: point.x,
          z: point.z + raidRoadTravel(age + subtick),
          elevation,
        });
      }
    }
    const shown: CombatView = {
      tick: view.tick,
      result: null,
      combatants: runners,
      healthChanges,
      healingFlights: [],
      actions: [],
      areaImpacts: [],
      endedProjectiles: [],
      homingShots: [],
      knockouts: [],
      projectiles: [],
    };
    const effects: CombatEffectScene = {
      view: shown,
      subtick,
      positions,
      height: (slot) => combatantHeight(runners[slot]!, subtick),
      barHeight: () => trainingDummy.barHeight,
      camera: scene.camera,
      reducedMotion: still,
      groundPointAfter: raidGroundPointAfter,
      ...(scene.statusName && { statusName: scene.statusName }),
    };
    draws.push(
      ...statusMarkDraws(effects),
      ...burnDraws(effects),
      ...hitDraws(effects),
      ...healingDraws(effects),
      ...iceDraws(effects),
    );
    return draws;
  };
}
