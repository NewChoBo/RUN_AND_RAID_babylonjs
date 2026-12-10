import {
  alliedHealPulse,
  areaEffectColors,
  attackColor,
  isSelfBurst,
  groundPulseCenter,
  groundPulseLight,
  isFullMoonSpin,
  sampleVortexField,
  visibleActionEffect,
  type ActionEffectFrame,
} from '#presentation/combat/effects/action-effects.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import { sampleAreaFlames } from '#presentation/combat/effects/area/area-flames.ts';
import {
  rangeLineMetres,
  ringBrushRoughness,
  sampleAreaImpactRim,
} from '#presentation/combat/effects/area/area-impact-rim.ts';
import { actionLocked } from '#game/combat/crowd-control.ts';
import { heroKit, type HeroKit } from '#game/heroes/hero-id.ts';
import { combatAttackEffect, type CombatAttackVisual } from '#content/combat/attack-effects.ts';
import type { CombatPoint, CombatTarget, Team } from '#game/combat/combat-state.ts';
import { skillKeys } from '#game/combat/skills/skill-rule.ts';
import { createBladeWave } from './blade-wave.ts';
import { createHofTurrets } from './heroes/hof/hof-turrets.ts';
import { createAirArrows } from './heroes/longshot/air-arrows.ts';
import { longshotArrowPalette } from './heroes/longshot/arrow-palette.ts';
import { createArrowRain } from './arrow-rain.ts';
import { createSwiftDaggerFx } from './heroes/swift/swift-dagger.ts';
import { createIgnitionFx, createFlameMaterial, type IgnitionFxOptions } from './ignition.ts';
import { createFirePillar } from './fire-pillar.ts';
import { firePillarFrame } from '#presentation/combat/effects/area/fire-pillar.ts';
import { sampleFieldPulseWaves } from '#presentation/combat/effects/area/field-pulse.ts';
import { createFlyingShots } from './flying-shots.ts';
import { createFlightLights } from './flight-lights.ts';
import { createPulseDome } from './pulse-dome.ts';
import { createGroundCracks } from './ground-cracks.ts';
import {
  linkEndpointLight,
  sampleHammerImpact,
  usesOnlyContactLight,
} from '#presentation/combat/effects/burst-light.ts';
import { createDrizzGrasp } from './heroes/drizz/drizz-grasp.ts';
import { brushMaskTexture } from './brush-mask.ts';
import { setRangeLine } from './range-line.ts';
import { lightSpriteMaterial, warmLightSprite } from './light-sprite.ts';
import { warmEffectModel } from './effect-models.ts';
import { createDashWind, type DashShoulders } from './dash-wind.ts';
import { createShadowBlades } from './heroes/kali/shadow-blades.ts';
import { createQuarryMarks } from './heroes/swift/quarry-mark.ts';
import { createHealingEffects } from './healing-effects.ts';
import { createFrozeEffects } from './heroes/froze/froze-effects.ts';
import { createHammerThrow } from './heroes/hammer/hammer-throw.ts';
import { createHammerImpact } from './heroes/hammer/hammer-impact.ts';
import { createJadeOrb } from './heroes/jade/jade-orb.ts';
import { createStatusEffects } from './status-effects.ts';
import {
  Color3,
  Constants,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  Texture,
  Vector3,
  type LinesMesh,
  type Scene,
  type TransformNode,
} from '@babylonjs/core';
import type { HeroId } from '#game/heroes/hero-id.ts';
import {
  createFxHomingSampler,
  currentActorPosition,
  fixedGroundPoint,
  flatFxGround,
  type FxGround,
  type FxActorPosition,
  type FxObjectiveContact,
  type FxObjectiveBodyOf,
  type FxHomingSampler,
} from '#presentation/combat/effects/effect-space.ts';
import { feetHeight } from '#game/combat/combat-floor.ts';
import { heroEffectModels, heroFx, skillFx } from '#content/combat/hero-fx/catalog.ts';
import { visiblePlacedTrapLights } from '#presentation/combat/effects/area/placed-trap-light.ts';
import { createHitEffects } from './hit-effects.ts';
import { createVortexField } from './vortex-field.ts';
import { combatDecoyStyle, sampleDecoyImpact } from '#presentation/combat/effects/status/decoy.ts';
import { heldFade } from '@run-and-raid/engine-core/runtime/envelope.ts';
import type { LightPattern } from '@run-and-raid/engine-core/fx.ts';

const tau = Math.PI * 2;

/**
 * What the effects of a match's heroes load and make before it starts: the shape of
 * `CombatFxPreload` from `src/presentation/combat/effects/fx-preload.ts`.
 */
interface EffectsPreload {
  readonly kits: readonly {
    readonly hero: HeroKit;
    readonly visuals: readonly CombatAttackVisual[];
  }[];
  readonly lights: readonly {
    readonly color: string;
    readonly pattern: LightPattern;
    readonly roughness: number;
  }[];
  readonly textures: readonly string[];
  readonly models: readonly string[];
}

/** Effects sample match ticks, so pausing, catching up and starting a rematch have no independent timers. */
interface CombatEffectsOptions {
  groundAt?: FxGround;
  hasBladeTrail?: (hero: HeroId) => boolean;
  shoulders?: (hero: HeroId) => DashShoulders | undefined;
  groundPointAfter?: (point: CombatPoint, ticks: number, tickRate?: number) => CombatPoint;
  actorPosition?: FxActorPosition;
  dashPosition?: FxActorPosition;
  objectiveContact?: FxObjectiveContact;
  /** The body of a target that is not a combatant, which its burn grows around. */
  objectiveBody?: FxObjectiveBodyOf;
  homing?: FxHomingSampler;
  rigFor?: (slot: number) => TransformNode | undefined;
  barHeight?: (slot: number) => number;
  /** How much effects around the body in a slot grow, for a body bigger than a hero's. */
  bodyScale?: IgnitionFxOptions['bodyScale'];
  objectiveMark?: (
    target: CombatTarget,
    tick: number,
  ) => (CombatPoint & { height: number }) | undefined;
}

export function createCombatEffects(
  scene: Scene,
  {
    groundAt = flatFxGround,
    hasBladeTrail = () => false,
    shoulders,
    groundPointAfter = fixedGroundPoint,
    actorPosition = currentActorPosition,
    dashPosition = actorPosition,
    objectiveContact = () => undefined,
    objectiveBody,
    rigFor = () => undefined,
    barHeight = () => 2.2,
    bodyScale = () => undefined,
    objectiveMark,
    homing = createFxHomingSampler(actorPosition, undefined, groundAt),
  }: CombatEffectsOptions = {},
) {
  const drawDashWind = createDashWind(scene, shoulders, dashPosition);
  const drawDrizzGrasp = createDrizzGrasp(scene, actorPosition);
  const drawTurrets = createHofTurrets(
    scene,
    groundPointAfter,
    actorPosition,
    objectiveContact,
    groundAt,
    // The turret models of the hero that sets them down, for its outfit.
    (hero, outfit, slot) => heroEffectModels(hero, outfit)[slot],
  );
  const drawAirArrows = createAirArrows(scene, groundPointAfter, groundAt);
  const drawSwiftDagger = createSwiftDaggerFx(
    scene,
    actorPosition,
    objectiveContact,
    rigFor,
    groundAt,
  );
  const fire = createFlameMaterial(scene);
  const drawIgnition = createIgnitionFx(scene, fire, {
    actorPosition,
    objectiveContact,
    bodyScale,
    objectiveBody,
  });
  const drawHits = createHitEffects(scene, fire, groundPointAfter);
  const drawJadeOrb = createJadeOrb(scene);
  const drawQuarryMarks = createQuarryMarks(scene, objectiveMark);
  const drawHealing = createHealingEffects(
    scene,
    groundPointAfter,
    groundAt === flatFxGround ? undefined : groundAt,
  );
  const drawFroze = createFrozeEffects(scene, homing);
  const drawHammer = createHammerThrow(scene, rigFor, actorPosition, homing);
  const drawStatus = createStatusEffects(scene);
  const burstParticles = createFlightLights(scene, 'ground pulse particle');
  const areaFlameSprites = createFlightLights(scene, 'area impact flame');
  const pulseColumns = createFlightLights(scene, 'ground pulse column');
  const pulseFlashes = createFlightLights(scene, 'ground pulse flash');
  const linkLights = createFlightLights(scene, 'lightning link endpoint');
  const materials = new Map<
    string,
    { sigil: StandardMaterial; light: StandardMaterial; rim: StandardMaterial }
  >();
  const masks = new Map<string, Texture>();
  function paint(hero: HeroKit, visual: CombatAttackVisual, override?: string) {
    const key = hero + '/' + visual + (override ? '/' + override : '');
    const existing = materials.get(key);
    if (existing) return existing;
    const light = new StandardMaterial(hero + ' impact light', scene);
    light.disableLighting = true;
    const ownCastColor = heroFx(hero).castColors?.[visual];
    light.emissiveColor = Color3.FromHexString(override ?? attackColor(hero, visual));
    const sigil = light.clone(hero + ' particle ink')!;
    if (ownCastColor) sigil.alphaMode = Constants.ALPHA_ADD;
    const sprite = heroFx(hero).sprite;
    let mask = masks.get(sprite);
    if (!mask) {
      mask = new Texture('./assets/raid/combat-feedback/particles/' + sprite + '.png', scene);
      masks.set(sprite, mask);
    }
    // The artist's PNGs store intensity in RGB on an opaque black background.
    mask.getAlphaFromRGB = true;
    sigil.opacityTexture = mask;
    sigil.backFaceCulling = false;
    sigil.disableDepthWrite = true;
    // Rings are brushed on: the same colour, broken into uneven strokes around the circle.
    const rim = light.clone(hero + ' rim ink')!;
    rim.opacityTexture = brushMaskTexture(scene, ringBrushRoughness);
    rim.disableDepthWrite = true;
    const ink = { sigil, light, rim };
    materials.set(key, ink);
    return ink;
  }
  function allocate() {
    const stamp = MeshBuilder.CreatePlane('raid ground sigil', { size: 1 }, scene);
    stamp.rotation.x = Math.PI / 2;
    const flare = MeshBuilder.CreatePlane('raid impact flash', { size: 1 }, scene);
    flare.billboardMode = Mesh.BILLBOARDMODE_ALL;
    const ring = MeshBuilder.CreateTorus(
      'raid impact rim',
      { diameter: 2, thickness: 0.037, tessellation: 40 },
      scene,
    );
    const pulseRings = new Map<string, Mesh>();
    const shards = Array.from({ length: 6 }, () =>
      MeshBuilder.CreateCylinder(
        'raid tracer',
        {
          diameterTop: 0,
          diameterBottom: 0.13,
          height: 1,
          tessellation: 4,
        },
        scene,
      ),
    );
    let sector: LinesMesh | undefined;
    let firePillar: ReturnType<typeof createFirePillar> | undefined;
    let sectorAngle: number | undefined;
    let rain: ReturnType<typeof createArrowRain> | undefined;
    let blades: ReturnType<typeof createShadowBlades> | undefined;
    let lightning: LinesMesh | undefined;
    const lightningEnds: CombatPoint[] = [];
    let swordCut: Mesh | undefined;
    let groundLight: Mesh | undefined;
    let pulseDome: ReturnType<typeof createPulseDome> | undefined;
    let groundCracks: ReturnType<typeof createGroundCracks> | undefined;
    let hammerImpact: ReturnType<typeof createHammerImpact> | undefined;
    const vortexFields = new Map<string, ReturnType<typeof createVortexField>>();
    let slamOrigin: CombatPoint | undefined;
    const parts = [stamp, flare, ring, ...shards];
    /**
     * Make the parts this effect otherwise makes on the first cast that needs them, for the kits of
     * a match, so they load and compile with the match.
     */
    function warm(kits: EffectsPreload['kits']) {
      swordCut ??= createBladeWave(scene, 'melee sword trail', new Color3(1, 0.81, 0.48));
      if (!groundLight) {
        groundLight = MeshBuilder.CreateGround('raid field light', { width: 1, height: 1 }, scene);
        groundLight.isPickable = false;
      }
      groundLight.material = lightSpriteMaterial(scene, '#ffffff', 'haze');
      pulseDome ??= createPulseDome(scene);
      groundCracks ??= createGroundCracks(scene);
      hammerImpact ??= createHammerImpact(scene, ringBrushRoughness);
      for (const { hero } of kits) {
        if (heroFx(hero).dashTrail === 'shadowBlades') blades ??= createShadowBlades(scene);
        for (const key of skillKeys) {
          const skillId = `${hero}:${key}` as const;
          const style = skillFx(skillId);
          if (style?.firePillar)
            firePillar ??= createFirePillar(scene, fire, style.firePillar, rangeLineMetres);
          if (style?.vortex && !vortexFields.has(skillId))
            vortexFields.set(skillId, createVortexField(scene, style.vortex, rangeLineMetres));
        }
      }
      hide();
    }
    function hide() {
      slamOrigin = undefined;
      for (const part of parts) part.setEnabled(false);
      for (const layer of pulseRings.values()) layer.setEnabled(false);
      sector?.setEnabled(false);
      firePillar?.hide();
      swordCut?.setEnabled(false);
      groundLight?.setEnabled(false);
      pulseDome?.hide();
      groundCracks?.hide();
      hammerImpact?.hide();
      for (const vortex of vortexFields.values()) vortex.hide();
      rain?.hide();
      blades?.hide();
      lightning?.dispose();
      lightning = undefined;
      lightningEnds.length = 0;
    }
    for (const part of parts) part.isPickable = false;
    hide();
    function draw(
      frame: ActionEffectFrame,
      view: CombatView,
      subtick: number,
      groundTick: number,
      reducedMotion: boolean,
    ) {
      const { cue, age, duration, delay } = frame;
      const { hero, skill, fx } = cue;
      const art = heroFx(heroKit(hero));
      // A skill with light lanes draws its lines from the frame, the same in every renderer.
      if (cue.lines?.length && !lightning && !skillFx(cue.skillId)?.lightLanes) {
        const seen = new Set<string>();
        const lines = cue.lines.map(({ from, to }) => {
          const key = `${to.x}/${to.z}`;
          if (!seen.has(key)) {
            seen.add(key);
            lightningEnds.push(to);
          }
          const dx = to.x - from.x,
            dz = to.z - from.z;
          const start = groundAt(from.x, from.z);
          const end = groundAt(to.x, to.z);
          return [
            new Vector3(from.x, start + 1.45, from.z),
            new Vector3(
              from.x + dx * 0.34 + dz * 0.03,
              start + (end - start) * 0.34 + 1.68,
              from.z + dz * 0.34 - dx * 0.03,
            ),
            new Vector3(
              from.x + dx * 0.66 - dz * 0.03,
              start + (end - start) * 0.66 + 1.33,
              from.z + dz * 0.66 + dx * 0.03,
            ),
            new Vector3(to.x, end + 1.45, to.z),
          ];
        });
        lightning = MeshBuilder.CreateLineSystem('Jade lightning', { lines }, scene);
        lightning.color = new Color3(0.55, 0.9, 1);
        lightning.isPickable = false;
      }
      const endpoint = lightningEnds.length && linkEndpointLight(cue, age, reducedMotion);
      if (endpoint) {
        const ink = lightSpriteMaterial(
          scene,
          endpoint.color,
          endpoint.pattern,
          endpoint.roughness,
          endpoint.texture,
        );
        for (const { x, z } of lightningEnds)
          linkLights.draw(x, groundAt(x, z) + 1.45, z, endpoint.width, endpoint.opacity, ink);
      }
      if (cue.phase === 'dash' && art.dashTrail === 'shadowBlades') {
        const combatant = view.combatants[cue.slot]!;
        blades ??= createShadowBlades(scene);
        if (combatant.respawn || actionLocked(combatant)) blades.hide();
        else
          blades.draw(
            actorPosition(combatant, subtick, groundTick < view.tick + subtick),
            Math.atan2(cue.to.x - cue.from.x, cue.to.z - cue.from.z),
            age,
            feetHeight(combatant, subtick),
          );
        return;
      }
      const lunge = fx === 'swiftLunge' && cue.phase === 'dash';
      const arrival = cue.motionImpact === 'pending' ? undefined : cue.motionImpact;
      const tickRate = view.combatants[cue.slot]!.tickRate;
      const impact = arrival
        ? groundPointAfter(arrival.point, Math.max(0, groundTick - arrival.tick), tickRate)
        : undefined;
      if ((fx === 'weaponSweep' || lunge) && !hasBladeTrail(hero)) {
        swordCut ??= createBladeWave(scene, 'melee sword trail', new Color3(1, 0.81, 0.48));
        const combatant = view.combatants[cue.slot]!;
        const point = impact ?? actorPosition(combatant, subtick, groundTick < view.tick + subtick);
        const phase = age / 12;
        const facing = cue.facing ?? Math.atan2(cue.to.x - cue.from.x, cue.to.z - cue.from.z);
        const direction = (cue.comboStep ?? 0) % 2 ? -1 : 1;
        swordCut.setEnabled(
          !combatant.respawn && !actionLocked(combatant) && phase >= 0 && phase < 1,
        );
        swordCut.rotation.set(0.16, facing + direction * (phase - 0.5) * 2.8, direction * 0.28);
        swordCut.position.set(
          point.x,
          0.85 +
            (arrival
              ? groundAt(point.x, point.z) + arrival.height
              : feetHeight(combatant, subtick)),
          point.z,
        );
        swordCut.scaling.set(1.6, 1, 2.5);
        swordCut.visibility = Math.max(0, 1 - phase * phase);
      } else swordCut?.setEnabled(false);
      // Swift cuts on arrival. The caster and sword already show both phases of the lunge.
      if (lunge) return;
      const kind = cue.aimKind;
      const roadMotion = cue.phase === 'dash';
      const groundAge = Math.max(0, groundTick - cue.tick);
      const afterContact = Math.max(0, groundAge - delay);
      let from = roadMotion ? groundPointAfter(cue.from, afterContact) : cue.from;
      let to =
        roadMotion || kind === 'field' || kind === 'leap'
          ? groundPointAfter(cue.to, groundAge)
          : cue.to;
      if (impact) {
        from = to = impact;
      } else if (isFullMoonSpin(cue)) {
        // The Full Moon finisher is a sweep around the combatant as the road passes underneath.
        from = to = actorPosition(
          view.combatants[cue.slot]!,
          subtick,
          groundTick < view.tick + subtick,
        );
      } else if (fx === 'hammerSlam') {
        // Use the caster's position on the contact tick. If a frame skipped over it,
        // interpolate from the cast position to the latest sim position.
        if (!slamOrigin) {
          const combatant = view.combatants[cue.slot]!;
          const fraction = delay / (view.tick - cue.tick);
          slamOrigin = {
            x: from.x + (combatant.x - from.x) * fraction,
            z: from.z + (combatant.z - from.z) * fraction,
          };
        }
        to = groundPointAfter(cue.impactOrigin ?? slamOrigin, afterContact);
      } else if (cue.footprint && kind === 'pulse' && !roadMotion) {
        // A burst around its caster lies on the road just ahead of where it was cast.
        to = groundPulseCenter(frame, groundTick, groundPointAfter, tickRate);
        from = isSelfBurst(cue) ? to : groundPointAfter(from, afterContact);
      }
      const vortex = sampleVortexField(frame, view.combatants[cue.slot]!.tickRate, reducedMotion);
      if (vortex && cue.skillId) {
        let meshes = vortexFields.get(cue.skillId);
        if (!meshes) {
          meshes = createVortexField(scene, vortex.style, rangeLineMetres);
          vortexFields.set(cue.skillId, meshes);
        }
        const floor = groundAt(to.x, to.z);
        meshes.draw(to, vortex, floor);
        const ink = lightSpriteMaterial(scene, vortex.style.wisp, 'mist', 0.35);
        for (const wisp of vortex.wisps)
          burstParticles.draw(
            to.x + wisp.x,
            floor + wisp.y,
            to.z + wisp.z,
            wisp.width,
            wisp.opacity,
            ink,
          );
        return;
      }
      const t = age / duration;
      const strength = skill === 3 ? 1.75 : skill === 'basic' ? 0.65 : 1;
      const radius = cue.footprint?.radius ?? strength;
      const footprintRadius = cue.footprint?.radius ?? 0;
      if (fx === 'arrowRain') {
        const tickRate = view.combatants[cue.slot]!.tickRate;
        to = groundPulseCenter(frame, groundTick, groundPointAfter, tickRate);
        const palette = longshotArrowPalette(scene);
        // One ring per damage pulse, on the field's own pulse clock and hit radius.
        const [wave] =
          groundAt === flatFxGround
            ? sampleFieldPulseWaves(cue, view.tick + subtick, tickRate, reducedMotion)
            : [];
        let waveRing = pulseRings.get('wave');
        if (wave && !waveRing) {
          waveRing = MeshBuilder.CreateTorus(
            'field pulse wave',
            { diameter: 2 - wave.thickness, thickness: wave.thickness, tessellation: 64 },
            scene,
          );
          waveRing.isPickable = false;
          pulseRings.set('wave', waveRing);
        }
        if (wave && waveRing) {
          waveRing.material = paint(heroKit(hero), cue.visual, wave.color).rim;
          waveRing.position.set(to.x, groundAt(to.x, to.z) + 0.09, to.z);
          waveRing.scaling.set(wave.radius, 1, wave.radius);
          waveRing.visibility = wave.opacity;
        }
        waveRing?.setEnabled(!!wave);
        ring.material = palette.skill;
        ring.position.set(to.x, groundAt(to.x, to.z) + 0.07, to.z);
        ring.scaling.set(radius, 0.35, radius);
        ring.visibility = 0.3 * heldFade(t, 1, 0.75);
        ring.setEnabled(groundAt === flatFxGround);
        rain ??= createArrowRain(scene, palette.skill, palette.wake);
        rain.draw(
          to,
          radius,
          age,
          cue.fieldTicks ?? duration,
          cue.id,
          reducedMotion,
          tickRate,
          groundAt,
        );
        return;
      }
      const groundPulse = groundPulseLight(frame, reducedMotion, tickRate);
      // Every pulse layer stands on the same shared road anchor as in the Three renderer.
      if (groundPulse) to = groundPulseCenter(frame, groundTick, groundPointAfter, tickRate);
      const floor = groundAt(to.x, to.z);
      if (groundPulse?.cracks) {
        groundCracks ??= createGroundCracks(scene);
        groundCracks.draw(to.x, to.z, groundPulse.cracks, floor);
      } else groundCracks?.hide();
      if (groundPulse?.dome) {
        pulseDome ??= createPulseDome(scene);
        pulseDome.draw(to.x, to.z, groundPulse.dome, floor);
      } else pulseDome?.hide();
      const fieldStyle = cue.attackKind === 'field' ? skillFx(cue.skillId)?.fieldLight : undefined;
      const { sigil, light, rim } = paint(
        heroKit(hero),
        cue.visual,
        groundPulse?.impactColor ?? fieldStyle?.rimColor ?? fieldStyle?.color,
      );
      const area = kind === 'field' || kind === 'leap' || kind === 'pulse';
      const healing = kind === 'ward';
      const direct = skill === 'basic' || cue.attackKind === 'direct';
      const impactTime =
        impact || delay || area || healing || direct || art.particles === 'heavy' ? 0 : 0.48;
      const burst = Math.max(0, (t - impactTime) / (1 - impactTime));
      const halfAngle = cue.footprint?.halfAngle;
      const pillar = firePillarFrame(cue, view.tick + subtick, tickRate, reducedMotion);
      if (pillar) {
        firePillar ??= createFirePillar(scene, fire, pillar.style, rangeLineMetres);
        const center = groundPulseCenter(frame, groundTick, groundPointAfter, tickRate);
        firePillar.draw(center, pillar, groundAt(center.x, center.z));
        return;
      }
      if (fx === 'hammerThrow' && arrival && impact) {
        const samples = sampleHammerImpact(
          age,
          view.combatants[cue.slot]!.tickRate,
          radius,
          reducedMotion,
        );
        hammerImpact ??= createHammerImpact(scene, ringBrushRoughness);
        hammerImpact.draw({ x: impact.x, y: floor + arrival.height, z: impact.z }, samples, floor);
        return;
      }
      const ringSize = radius * Math.min(1, 0.18 + burst * 4);
      const fade = heldFade(t, 1, 0.75);
      const angle = tau * t;
      // Keep the feathered light inside the footprint and anchored to the same patch of road.
      if (
        groundPulse ||
        (!reducedMotion &&
          cue.attackKind === 'field' &&
          (fieldStyle ||
            cue.visual === 'fire' ||
            cue.visual === 'poison' ||
            cue.visual === 'magic'))
      ) {
        if (!groundLight) {
          groundLight = MeshBuilder.CreateGround(
            'raid field light',
            { width: 1, height: 1 },
            scene,
          );
          groundLight.isPickable = false;
        }
        const haze = cue.visual !== 'magic';
        const swell = cue.fieldPulse ? (1 + Math.cos((tau * age) / cue.fieldPulse)) / 2 : 1 - t;
        groundLight.material = lightSpriteMaterial(
          scene,
          areaEffectColors(hero, cue.skillId, cue.visual, cue.attackKind === 'field').body,
          groundPulse?.pattern ?? fieldStyle?.pattern ?? (haze ? 'haze' : 'halo'),
          groundPulse?.roughness ?? fieldStyle?.roughness,
        );
        groundLight.position.set(to.x, floor + 0.065, to.z);
        // A void turns steadily, like something being drawn in. Smoke only sways.
        groundLight.rotation.y =
          fieldStyle?.pattern === 'void'
            ? age * 0.05
            : haze && !groundPulse
              ? 0.28 * Math.sin(age * 0.12 + cue.slot)
              : 0;
        const diameter =
          groundPulse?.diameter ?? radius * (fieldStyle?.widthInRadii ?? 1.4 + 0.35 * swell);
        groundLight.scaling.set(diameter, 1, diameter);
        groundLight.visibility =
          groundPulse?.opacity ?? (fieldStyle?.opacity ?? 0.18 + 0.18 * swell) * fade;
        groundLight.setEnabled(groundLight.visibility > 0);
      } else groundLight?.setEnabled(false);
      stamp.setEnabled(halfAngle === undefined && (area || skill === 3));
      stamp.material = flare.material = sigil;
      flare.visibility = 1;
      ring.visibility = footprintRadius ? (fieldStyle?.rimOpacity ?? 0.65) * fade : 1;
      stamp.position.set(to.x, floor + 0.08, to.z);
      stamp.rotation.y = art.particles === 'vortex' ? angle : cue.slot * 0.7;
      stamp.scaling.setAll(2 * ringSize * fade);
      ring.material = rim;
      ring.setEnabled(
        halfAngle === undefined && (footprintRadius > 0 || area || healing || skill === 3),
      );
      if (halfAngle !== undefined) {
        if (!sector || sectorAngle !== halfAngle) {
          sector?.dispose();
          const points = Array.from({ length: 33 }, (_, i) => {
            const angle = halfAngle * (i / 16 - 1);
            return new Vector3(Math.sin(angle), 0, Math.cos(angle));
          });
          sector = MeshBuilder.CreateLines(
            'skill sector rim',
            { points: [Vector3.Zero(), ...points, Vector3.Zero()] },
            scene,
          );
          sector.isPickable = false;
          sectorAngle = halfAngle;
        }
        sector.color = light.emissiveColor;
        sector.position.set(from.x, groundAt(from.x, from.z) + 0.1, from.z);
        sector.rotation.y = cue.facing ?? 0;
        sector.scaling.setAll(radius);
        sector.alpha = 0.7 * fade;
        sector.setEnabled(true);
      } else sector?.setEnabled(false);
      ring.position.set(
        to.x,
        floor + (footprintRadius ? 0.1 : healing ? 0.25 + t * 1.6 : 0.1 + 0.04 * Math.sin(angle)),
        to.z,
      );
      const boundary = footprintRadius || ringSize * fade;
      ring.scaling.set(boundary, 1, boundary);
      // A ring that marks a range is a thin line, as wide whatever the range.
      if (footprintRadius) setRangeLine(ring, boundary, rangeLineMetres);
      if ((fx === 'weaponSweep' || isFullMoonSpin(cue)) && hasBladeTrail(hero)) {
        stamp.setEnabled(false);
        flare.setEnabled(false);
        for (const shard of shards) shard.setEnabled(false);
        return;
      }
      flare.setEnabled(true);
      const travel = impactTime ? Math.min(1, t / impactTime) : 1;
      const x = from.x + (to.x - from.x) * travel;
      const z = from.z + (to.z - from.z) * travel;
      const startY = groundAt(cue.from.x, cue.from.z) + cue.fromY;
      const endY = groundAt(cue.to.x, cue.to.z) + cue.toY;
      const y = arrival ? floor + 0.9 + arrival.height : startY + (endY - startY) * travel;
      flare.position.set(x, area ? floor + 0.4 : y, z);
      flare.scaling.setAll((0.5 + Math.sin(Math.PI * t) * 1.8) * strength * fade);
      if (groundPulse) {
        for (const shard of shards) shard.setEnabled(false);
        if (groundPulse.rings) {
          stamp.setEnabled(false);
          flare.setEnabled(false);
          ring.setEnabled(false);
          for (const [index, sample] of groundPulse.rings.entries()) {
            const key = `${index}/${sample.thickness ?? 'default'}`;
            let layer = pulseRings.get(key);
            if (!layer) {
              layer = MeshBuilder.CreateTorus(
                'ground pulse ring',
                {
                  diameter: 2 - (sample.thickness ?? 0),
                  thickness: sample.thickness ?? 0.014,
                  tessellation: 64,
                },
                scene,
              );
              layer.isPickable = false;
              pulseRings.set(key, layer);
            }
            layer.material = sample.color
              ? paint(heroKit(hero), cue.visual, sample.color).rim
              : rim;
            layer.position.set(to.x, floor + sample.height, to.z);
            layer.scaling.set(sample.radius, 1, sample.radius);
            layer.visibility = sample.opacity;
            layer.setEnabled(sample.opacity > 0);
          }
        }
        const pulseFlash = groundPulse.flash;
        if (pulseFlash)
          pulseFlashes.draw(
            to.x,
            floor + pulseFlash.height,
            to.z,
            pulseFlash.width,
            pulseFlash.opacity,
            lightSpriteMaterial(scene, pulseFlash.color, pulseFlash.pattern, pulseFlash.roughness),
            { rotation: pulseFlash.rotation },
          );
        if (groundPulse.streaks.length) {
          const streakInk = lightSpriteMaterial(
            scene,
            groundPulse.streakColor!,
            groundPulse.streakPattern!,
            groundPulse.streakRoughness,
          );
          for (const streak of groundPulse.streaks)
            pulseColumns.draw(
              to.x + streak.x,
              floor + streak.y,
              to.z + streak.z,
              streak.width,
              streak.opacity,
              streakInk,
              { height: streak.height },
            );
        }
        const column = groundPulse.column;
        if (column)
          pulseColumns.draw(
            to.x,
            floor + column.height / 2,
            to.z,
            column.width,
            column.opacity,
            lightSpriteMaterial(scene, column.color, column.pattern, column.roughness),
            { height: column.height },
          );
        const ink = lightSpriteMaterial(
          scene,
          groundPulse.particleColor,
          groundPulse.particlePattern,
          groundPulse.particleRoughness,
        );
        for (const particle of groundPulse.particles)
          burstParticles.draw(
            to.x + particle.x,
            floor + particle.y,
            to.z + particle.z,
            particle.width,
            particle.opacity,
            ink,
          );
        return;
      }
      for (const [i, shard] of shards.entries()) {
        const a = (tau * i) / shards.length + cue.slot;
        const phase = (age / 15 + i * 0.19) % 1;
        shard.material = light;
        shard.setEnabled(true);
        if (art.particles === 'arrows' && !area && travel < 1) {
          shard.setEnabled(i === 0);
          shard.position.set(x, y, z);
          shard.rotation.set(Math.PI / 2, Math.atan2(to.x - from.x, to.z - from.z), 0);
          shard.scaling.set(1.2, 1.48 * strength, 1.2);
        } else {
          const spiral = art.particles === 'vortex' || art.particles === 'spiral';
          const sweep =
            halfAngle === undefined
              ? a + (spiral ? angle : 0)
              : Math.PI / 2 - (cue.facing ?? 0) + halfAngle * ((2 * i) / (shards.length - 1) - 1);
          const spread = (area ? ringSize * 0.78 : 0.65 * strength) * (0.25 + t * 0.75);
          shard.position.set(
            x + Math.cos(sweep) * spread,
            (area ? floor + 0.13 : y) + (spiral ? phase : Math.sin(Math.PI * t)) * strength,
            z + Math.sin(sweep) * spread,
          );
          shard.rotation.set(0, -sweep, art.particles === 'heavy' ? -1.2 : -0.48);
          shard.scaling.set(strength, (area ? 0.72 : 0.39) * strength, strength).scaleInPlace(fade);
        }
      }
    }
    return { draw, hide, warm };
  }
  const active = new Map<number, ReturnType<typeof allocate>>();
  const pool: ReturnType<typeof allocate>[] = [];
  const areaRims: Mesh[] = [];
  const trapLights: Mesh[] = [];
  const drawFlyingShots = createFlyingShots(
    scene,
    (kit, skill) => paint(kit, combatAttackEffect(kit, skill).visual).light,
    homing,
    actorPosition,
    groundAt,
  );
  let match: CombatView | undefined;
  /**
   * Make what the effects of a match's heroes draw before the match starts: their materials,
   * masks, sprite images and models. The stage compiles them afterwards.
   */
  async function warm(preload: EffectsPreload) {
    for (const { hero, visuals } of preload.kits) for (const visual of visuals) paint(hero, visual);
    for (const { color, pattern, roughness } of preload.lights)
      lightSpriteMaterial(scene, color, pattern, roughness);
    drawHits.warm();
    drawStatus.warm();
    // One effect ready in the pool, with every part a cast of these kits makes.
    const ready = allocate();
    ready.warm(preload.kits);
    pool.push(ready);
    await Promise.all([
      ...preload.textures.map((url) => warmLightSprite(scene, url)),
      ...preload.models.map((url) => warmEffectModel(scene, url)),
    ]);
  }
  const draw = (
    view: CombatView,
    subtick: number,
    outfits: readonly (string | undefined)[] = [],
    localTeam: Team = 0,
    reducedMotion = false,
    groundTick = view.tick + subtick,
    positions = view.combatants.map((combatant) =>
      actorPosition(combatant, subtick, groundTick < view.tick + subtick),
    ),
  ) => {
    drawDashWind(view, subtick);
    drawDrizzGrasp(view, subtick, localTeam, reducedMotion, groundTick);
    drawTurrets(view, subtick, outfits, groundTick, reducedMotion, localTeam);
    drawAirArrows(view, subtick, groundTick, reducedMotion);
    drawSwiftDagger(view, subtick, groundTick);
    drawIgnition(view, subtick, groundTick, reducedMotion);
    drawHits(view, subtick, localTeam, reducedMotion, groundTick);
    let trapCount = 0;
    for (const { point, diameter, style } of visiblePlacedTrapLights(
      view.combatants,
      localTeam,
      groundTick,
      groundPointAfter,
    )) {
      const light = (trapLights[trapCount++] ??= MeshBuilder.CreateGround(
        'armed trap',
        { width: 1, height: 1 },
        scene,
      ));
      light.material = lightSpriteMaterial(scene, style.color, style.pattern, style.roughness);
      light.position.set(point.x, groundAt(point.x, point.z) + 0.065, point.z);
      light.scaling.set(diameter, 1, diameter);
      light.visibility = style.opacity;
      light.isPickable = false;
      light.setEnabled(true);
    }
    for (let i = trapCount; i < trapLights.length; i++) trapLights[i]!.setEnabled(false);
    const now = view.tick + subtick;
    let rimCount = 0;
    function drawAreaRim(
      center: CombatPoint,
      radius: number,
      hero: HeroId,
      visual: CombatAttackVisual,
      opacity: number,
      color?: string,
    ) {
      const rim = (areaRims[rimCount++] ??= MeshBuilder.CreateTorus(
        'combat area rim',
        { diameter: 2 - 0.035, thickness: 0.035, tessellation: 40 },
        scene,
      ));
      rim.position.set(center.x, groundAt(center.x, center.z) + 0.09, center.z);
      rim.scaling.set(radius, 1, radius);
      setRangeLine(rim, radius, rangeLineMetres);
      rim.material = paint(heroKit(hero), visual, color).rim;
      rim.visibility = opacity;
      rim.isPickable = false;
      rim.setEnabled(true);
    }
    for (const impact of view.areaImpacts ?? []) {
      const combatant = view.combatants[impact.slot]!;
      const age = (now - impact.tick) / combatant.tickRate;
      const skillId = `${combatant.hero}:${skillKeys[impact.skill]}` as const;
      const decoy = sampleDecoyImpact(combatant, impact, age);
      if (decoy) {
        const point = groundPointAfter(
          impact,
          Math.max(0, groundTick - impact.tick),
          combatant.tickRate,
        );
        const visual = combatAttackEffect(combatant.hero, impact.skill).visual;
        drawAreaRim(
          point,
          impact.radius,
          combatant.hero,
          visual,
          decoy.rim.opacity,
          decoy.rim.color,
        );
        if (decoy.flash.opacity > 0 && !reducedMotion)
          burstParticles.draw(
            point.x,
            groundAt(point.x, point.z) + 0.94,
            point.z,
            decoy.flash.width,
            decoy.flash.opacity,
            lightSpriteMaterial(scene, decoy.flash.color, 'glint'),
          );
        continue;
      }
      const areaFlames = skillFx(skillId)?.areaFlames;
      const visual = combatAttackEffect(combatant.hero, impact.skill).visual;
      if (areaFlames) {
        if (age < 0 || age >= areaFlames.seconds) continue;
        const point = groundPointAfter(
          impact,
          Math.max(0, groundTick - impact.tick),
          combatant.tickRate,
        );
        const { flames } = sampleAreaFlames(areaFlames, impact.radius, age, reducedMotion);
        const rim = sampleAreaImpactRim(combatant.hero, impact, age);
        if (rim) drawAreaRim(point, rim.radius, combatant.hero, visual, rim.opacity, rim.color);
        for (const flame of flames)
          areaFlameSprites.draw(
            point.x + flame.x,
            groundAt(point.x + flame.x, point.z + flame.z) + flame.height / 2,
            point.z + flame.z,
            flame.width,
            flame.opacity,
            fire,
            { height: flame.height },
          );
        continue;
      }
      const rim = sampleAreaImpactRim(combatant.hero, impact, age);
      if (!rim) continue;
      drawAreaRim(
        groundPointAfter(impact, Math.max(0, groundTick - impact.tick), combatant.tickRate),
        rim.radius,
        combatant.hero,
        visual,
        rim.opacity,
        rim.color,
      );
    }
    for (const combatant of view.combatants) {
      const spin = combatant.spin;
      if (
        !spin ||
        combatant.respawn ||
        (combatant.team !== localTeam && (combatant.heroView.concealedUntil ?? 0) > view.tick)
      )
        continue;
      const visual = combatAttackEffect(combatant.hero, spin.skill).visual;
      drawAreaRim(positions[combatant.slot]!, spin.radius, combatant.hero, visual, 0.48);
    }
    for (let i = rimCount; i < areaRims.length; i++) areaRims[i]!.setEnabled(false);
    drawFlyingShots(view, subtick, reducedMotion);
    const visible: ActionEffectFrame[] = [];
    for (const cue of view.actions) {
      const finisher = isFullMoonSpin(cue);
      const combatant = view.combatants[cue.slot]!;
      const art = heroFx(heroKit(cue.hero));
      if (
        !(
          finisher &&
          (!combatant.heroView.rootedTicks ||
            (combatant.stunned && !combatant.jumping && !combatant.leap))
        ) &&
        !skillFx(cue.skillId)?.phaseAura &&
        !alliedHealPulse(view, cue) &&
        !usesOnlyContactLight(cue.skillId) &&
        combatDecoyStyle(cue.hero)?.skill !== cue.skill &&
        cue.fx !== 'custom' &&
        !(cue.fx === 'trackingDagger' && heroFx(cue.hero)?.ownTrackingDagger) &&
        !(cue.fx === 'hammerThrow' && !cue.motionImpact) &&
        !(cue.fx === 'hammerSlam' && cue.releaseTick !== undefined && !cue.impactOrigin) &&
        !cue.projectile &&
        !(cue.fx === 'dashOnly' && cue.phase === 'dash') &&
        !(cue.skill !== 'basic' && art.skills?.[skillKeys[cue.skill]]?.suppressDefaultSpin) &&
        !(cue.phase === 'dash' && art.suppressDefaultDash && !art.dashTrail) &&
        cue.attackKind !== 'projectile' &&
        cue.attackKind !== 'lockedProjectile'
      ) {
        const effect = visibleActionEffect(view, cue, now);
        if (effect) visible.push(effect);
      }
    }
    for (const [id, fx] of active) {
      if (match?.actions === view.actions && visible.some(({ cue }) => cue.id === id)) continue;
      fx.hide();
      pool.push(fx);
      active.delete(id);
    }
    match = view;
    for (const effect of visible) {
      const id = effect.cue.id;
      const fx = active.get(id) ?? pool.pop() ?? allocate();
      active.set(id, fx);
      fx.draw(effect, view, subtick, groundTick, reducedMotion);
    }
    burstParticles.end();
    areaFlameSprites.end();
    pulseColumns.end();
    pulseFlashes.end();
    linkLights.end();
    drawJadeOrb(view, positions, subtick);
    drawQuarryMarks(view, positions, subtick, barHeight);
    drawHealing(view, positions, subtick, localTeam, barHeight, reducedMotion, groundTick);
    drawFroze(view, positions, subtick, localTeam, reducedMotion);
    drawHammer(view, subtick, reducedMotion);
    drawStatus(view, positions, subtick, localTeam, barHeight, reducedMotion, bodyScale);
  };
  return Object.assign(draw, { warm });
}
