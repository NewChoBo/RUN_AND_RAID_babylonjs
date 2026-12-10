import {
  Color3,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  type Scene,
} from '@babylonjs/core';
import { RAID_IMPACT_FEEDBACK } from '#content/raid/battle/impact-feedback.ts';
import {
  trainingEffectLabel,
  trainingEffectTiming,
  trainingExhibitLabelRange,
  trainingExhibits,
  trainingMistArt,
} from '../../../../../features/raid/training/training-effects.ts';
import { displacedPosition } from '#game/combat/movement/displacement.ts';
import { CombatEffectKind } from '#game/combat/effect-kind.ts';
import { RAID_HZ } from '#game/raid/raid-rules.ts';
import type { HealthChange, CombatPoint, CombatantView } from '#game/combat/combat-state.ts';
import type { RaidView } from '#game/raid/raid-view.ts';
import { combatantHeight } from '#game/combat/combatant-height.ts';
import { raidGroundPointAfter, raidRoadTravel } from '#game/raid/movement/runner-motion.ts';
import { createBarrier } from '../../effects/barrier.ts';
import { createFlightLights } from '../../effects/flight-lights.ts';
import { counterFx } from '#content/combat/hero-fx/froze.ts';
import { createFrostBladeOrbit } from '../../effects/heroes/froze/frost-blades.ts';
import { createHealingEffects } from '../../effects/healing-effects.ts';
import { createHitEffects } from '../../effects/hit-effects.ts';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';
import { createFlameMaterial, createIgnitionFx } from '../../effects/ignition.ts';
import { lightSpriteMaterial } from '../../effects/light-sprite.ts';
import { createStatusEffects, hasStatusLabel } from '../../effects/status-effects.ts';
import { createRaidTrainingDummy } from './raid-training-dummy.ts';
import { createTrainingMistIcons } from './raid-training-mist-icons.ts';

type Exhibit = (typeof trainingExhibits)[number];
type ExhibitFrame = Pick<
  RaidView,
  'tick' | 'combatants' | 'healthChanges' | 'healingFlights' | 'result'
>;
const {
  loopTicks,
  activeTicks: effectTicks,
  mistRiseTicks,
  mistFadeTicks,
  slowPercent,
} = trainingEffectTiming;
const height = () => 2.58;

function makeExhibit(scene: Scene, exhibit: Exhibit) {
  const label = MeshBuilder.CreatePlane(
    'training exhibit ' + exhibit.effect,
    { width: 2.85, height: 0.54 },
    scene,
  );
  label.billboardMode = Mesh.BILLBOARDMODE_ALL;
  label.position.set(exhibit.x, 0, exhibit.z);
  label.isPickable = false;
  const texture = new DynamicTexture(label.name, { width: 512, height: 96 }, scene, false);
  texture.drawText(
    trainingEffectLabel(exhibit.effect),
    null,
    65,
    '700 42px sans-serif',
    '#fff1c1',
    '#292319',
    true,
    true,
  );
  const ink = new StandardMaterial(label.name, scene);
  ink.disableLighting = true;
  ink.diffuseColor = Color3.Black();
  ink.emissiveTexture = texture;
  ink.backFaceCulling = false;
  label.material = ink;
  const dummy = createRaidTrainingDummy(scene);
  const barrier =
    exhibit.effect === CombatEffectKind.Barrier ? createBarrier(scene, 'training exhibit') : null;
  const orbit = exhibit.effect === CombatEffectKind.Counter ? createFrostBladeOrbit(scene) : null;
  return { label, dummy, barrier, orbit, hasStatusLabel: hasStatusLabel(exhibit.effect) };
}

/** Exhibit-only actors feed the existing FX readers and never enter the match or target list. */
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
  return {
    ...template,
    slot,
    team: 0,
    hero: effect === CombatEffectKind.Burn ? 'flare' : template.hero,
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
    },
  };
}

function samplePosition(exhibit: Exhibit, runner: CombatantView, age: number, subtick: number) {
  const { effect, x, z } = exhibit;
  if (effect !== CombatEffectKind.Push && effect !== CombatEffectKind.Pull) return runner;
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

export function createRaidTrainingGallery(scene: Scene) {
  const displays = trainingExhibits.map((exhibit) => makeExhibit(scene, exhibit));
  const flames = createFlameMaterial(scene);
  const status = createStatusEffects(scene);
  const ignite = createIgnitionFx(
    scene,
    flames,
    raidEffectSpace.actorPosition,
    raidEffectSpace.objectiveContact,
  );
  const hit = createHitEffects(scene, flames, raidGroundPointAfter);
  const heal = createHealingEffects(scene, raidGroundPointAfter);
  const mist = createFlightLights(scene, 'training effect mist');
  const icons = createTrainingMistIcons(scene);
  let visible = false;
  function drawMist(
    exhibit: Exhibit,
    point: CombatPoint,
    floor: number,
    age: number,
    still: boolean,
  ) {
    const rise = Math.min(1, age / mistRiseTicks);
    const fade = 1 - Math.max(0, age - effectTicks) / mistFadeTicks;
    if (rise === 0 || fade <= 0) return;
    const art = trainingMistArt;
    const opacity = art.opacity * rise * fade ** 2;
    const material = lightSpriteMaterial(scene, exhibit.mist, 'mist');
    for (let i = 0; i < art.layers; i++) {
      const angle =
        (still ? 0 : (age / RAID_HZ) * art.driftRadiansPerSecond) + (i * Math.PI * 2) / art.layers;
      const spread = art.spreadMetres + art.spreadStepMetres * i;
      mist.draw(
        point.x + spread * Math.cos(angle),
        floor + art.heightMetres + art.heightStepMetres * i + art.bobMetres * Math.sin(angle * 2),
        point.z + spread * Math.sin(angle),
        art.diameterMetres + art.diameterStepMetres * i,
        opacity * (1 - art.opacityStep * i),
        material,
      );
    }
  }
  function drawEffects(
    view: ExhibitFrame,
    positions: readonly CombatPoint[],
    subtick: number,
    still: boolean,
  ) {
    status(view, positions, subtick, 0, height, still);
    ignite(view, subtick, undefined, still);
    hit(view, subtick, 0, still);
    heal(view, positions, subtick, 0, height, still);
  }
  function hideExhibit(display: ReturnType<typeof makeExhibit>) {
    display.label.setEnabled(false);
    display.dummy.hide();
    display.barrier?.setEnabled(false);
    display.orbit?.setEnabled(false);
  }
  return {
    draw(view: RaidView, viewer: CombatPoint, subtick: number, still: boolean) {
      const dummySlot = view.training?.dummySlot;
      if (dummySlot == null) return;
      const template = view.combatants[dummySlot]!;
      const combatants: CombatantView[] = [],
        positions: CombatPoint[] = [],
        healthChanges: HealthChange[] = [];
      // Keep one slot per exhibit. The scene frustum culls off-screen meshes.
      for (const [slot, exhibit] of trainingExhibits.entries()) {
        const display = displays[slot]!;
        const age = (view.tick + exhibit.phaseOffset) % loopTicks;
        const runner = sampleRunner(template, exhibit, slot, view.tick, age);
        const point = samplePosition(exhibit, runner, age, subtick);
        const elevation = combatantHeight(runner, subtick);
        combatants.push(runner);
        positions.push(point);
        display.label.position.y = display.dummy.height + 0.97 + elevation;
        const { full, fadeOut } = trainingExhibitLabelRange;
        const labelDistance = Math.abs(exhibit.z - viewer.z);
        display.label.visibility = Math.max(
          0,
          Math.min(1, (fadeOut - labelDistance) / (fadeOut - full)),
        );
        display.label.setEnabled(
          display.label.visibility > 0 && (!display.hasStatusLabel || age >= effectTicks),
        );
        display.dummy.draw(point, elevation, age, still);
        drawMist(exhibit, point, elevation, age + subtick, still);
        icons.draw(exhibit.effect, exhibit.mist, point, elevation, age + subtick, still);
        if (display.barrier) {
          display.barrier.position.set(point.x, 1.16, point.z);
          display.barrier.scaling.set(1.2, 1.64, 1.2);
          display.barrier.setEnabled(age < effectTicks);
        }
        if (display.orbit) {
          display.orbit.position.set(point.x, elevation + counterFx.hipHeightMetres, point.z);
          display.orbit.rotation.y = still
            ? 0
            : -((age + subtick) * counterFx.turnRadiansPerSecond) / RAID_HZ;
          display.orbit.setEnabled(age < effectTicks);
        }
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
      mist.end();
      icons.end();
      visible = true;
      drawEffects(
        { tick: view.tick, result: null, combatants, healthChanges, healingFlights: [] },
        positions,
        subtick,
        still,
      );
    },
    hide() {
      if (!visible) return;
      for (const display of displays) hideExhibit(display);
      mist.end();
      icons.end();
      drawEffects(
        { tick: 0, result: null, combatants: [], healthChanges: [], healingFlights: [] },
        [],
        0,
        true,
      );
      visible = false;
    },
  };
}
