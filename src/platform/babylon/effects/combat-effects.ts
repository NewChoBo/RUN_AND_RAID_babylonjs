import type { CombatView } from '#game/combat/combat-match.ts';
import { leapTravelTicks } from '#game/combat/air-timing.ts';
import { actionLocked } from '#game/combat/crowd-control.ts';
import { attackTiming } from '#content/combat/attack-timing.ts';
import { fullMoon } from '#game/heroes/kaiken/tuning.ts';
import { heroKit, type HeroKit } from '#game/heroes/hero-id.ts';
import { combatAttackEffect, type CombatAttackVisual } from '#content/combat/attack-effects.ts';
import type { CombatAction, CombatPoint, CombatTarget, Team } from '#game/combat/combat-state.ts';
import { appearance } from '../actors/hero-appearance.ts';
import { createBladeWave } from './blade-wave.ts';
import { createHofTurrets } from './heroes/hof/hof-turrets.ts';
import { createAirArrows } from './heroes/longshot/air-arrows.ts';
import { longshotArrowPalette } from './heroes/longshot/arrow-palette.ts';
import { createArrowRain } from './arrow-rain.ts';
import { createSwiftDaggerFx } from './heroes/swift/swift-dagger.ts';
import { createIgnitionFx, createFlameMaterial } from './ignition.ts';
import { createRaidFirePillar } from './fire-pillar.ts';
import { createFlyingShots } from './flying-shots.ts';
import { createDrizzGrasp } from './heroes/drizz/drizz-grasp.ts';
import { raidLightMaterial } from './light-sprite.ts';
import { createRaidDashWind, type DashShoulders } from './dash-wind.ts';
import { createShadowBlades } from './heroes/kali/shadow-blades.ts';
import { frozeCastColors } from './heroes/froze/fx-tuning.ts';
import { createQuarryMarks } from './heroes/swift/quarry-mark.ts';
import { createRaidHealingEffects } from './healing-effects.ts';
import { createRaidFrozeEffects } from './heroes/froze/froze-effects.ts';
import { createRaidHammerThrow } from './heroes/hammer/hammer-throw.ts';
import { createRaidJadeOrb } from './heroes/jade/jade-orb.ts';
import { createRaidStatusEffects } from './status-effects.ts';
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
  type FxActorPosition,
  type FxObjectiveContact,
  type FxHomingSampler,
} from './effect-space.ts';
import { combatantHeight } from '#game/combat/combatant-height.ts';
import { attackColors, createRaidHitEffects } from './hit-effects.ts';

const isFullMoonSpin = (cue: CombatAction) => cue.fx === 'fullMoon' && cue.phase === 'spin';

const lifetime = (cue: CombatAction) =>
  cue.fx === 'firePillar'
    ? (cue.fieldImpactTick ?? cue.tick) - cue.tick + 28
    : cue.aimKind === 'field'
      ? Math.max(36, (cue.fieldTicks ?? 0) + 4)
      : isFullMoonSpin(cue)
        ? fullMoon.spinTicks
        : cue.skill === 3
          ? 28
          : cue.skill === 'basic'
            ? 10
            : 18;
const tau = Math.PI * 2;

// First forward strike / downswing in the four authored 30 FPS battle skins of each hero.
function contactDelay(cue: CombatAction) {
  if (cue.motionImpact === 'pending') return Infinity;
  if (cue.motionImpact) return cue.motionImpact.tick - cue.tick;
  if (cue.releaseTick !== undefined) return cue.releaseTick - cue.tick;
  if (cue.fx === 'hammerSlam') return attackTiming.hammer.slamContact;
  if (cue.fx === 'hammerLeap' && cue.phase === 'ground')
    return attackTiming.hammer.leapContact - leapTravelTicks(30);
  return 0;
}

function interruptedBeforeContact(view: CombatView, cue: CombatAction, contact: number) {
  const runner = view.runners[cue.slot]!;
  if (
    runner.respawn &&
    view.knockouts?.some(
      ({ victim, tick }) => victim === cue.slot && tick >= cue.tick && tick <= contact,
    )
  )
    return true;
  // Hammer's leap records its action on landing. Takeoff already replaced the previous swing.
  if (runner.leap && view.tick - runner.leap.elapsed <= contact) return true;
  return view.actions.some((next) => {
    if (next.slot !== cue.slot || next.id <= cue.id || next.skill === 'basic') return false;
    const takeoff = next.fx === 'hammerLeap' && next.phase === 'ground';
    return next.tick - (takeoff ? leapTravelTicks(runner.tickRate) : 0) <= contact;
  });
}

/** Effects sample match ticks, so pausing, catching up and starting a rematch have no independent timers. */
interface CombatEffectsOptions {
  hasBladeTrail?: (hero: HeroId) => boolean;
  shoulders?: (hero: HeroId) => DashShoulders | undefined;
  groundPointAfter?: (point: CombatPoint, ticks: number) => CombatPoint;
  actorPosition?: FxActorPosition;
  dashPosition?: FxActorPosition;
  objectiveContact?: FxObjectiveContact;
  homing?: FxHomingSampler;
  rigFor?: (slot: number) => TransformNode | undefined;
  barHeight?: (slot: number) => number;
  objectiveMark?: (
    target: CombatTarget,
    tick: number,
  ) => (CombatPoint & { height: number }) | undefined;
}

export function createCombatEffects(
  scene: Scene,
  {
    hasBladeTrail = () => false,
    shoulders,
    groundPointAfter = fixedGroundPoint,
    actorPosition = currentActorPosition,
    dashPosition = actorPosition,
    objectiveContact = () => undefined,
    rigFor = () => undefined,
    barHeight = () => 2.2,
    objectiveMark,
    homing = createFxHomingSampler(actorPosition),
  }: CombatEffectsOptions = {},
) {
  const drawDashWind = createRaidDashWind(scene, shoulders, dashPosition);
  const drawDrizzGrasp = createDrizzGrasp(scene, actorPosition);
  const drawTurrets = createHofTurrets(scene, groundPointAfter, actorPosition, objectiveContact);
  const drawAirArrows = createAirArrows(scene, groundPointAfter);
  const drawSwiftDagger = createSwiftDaggerFx(scene, actorPosition, objectiveContact, rigFor);
  const fire = createFlameMaterial(scene);
  const drawIgnition = createIgnitionFx(scene, fire, actorPosition, objectiveContact);
  const drawHits = createRaidHitEffects(scene, fire, groundPointAfter);
  const drawJadeOrb = createRaidJadeOrb(scene);
  const drawQuarryMarks = createQuarryMarks(scene, objectiveMark);
  const drawHealing = createRaidHealingEffects(scene, groundPointAfter);
  const drawFroze = createRaidFrozeEffects(scene, homing);
  const drawHammer = createRaidHammerThrow(scene, rigFor, actorPosition, homing);
  const drawStatus = createRaidStatusEffects(scene);
  const hammerGold = new StandardMaterial('Hammer impact gold', scene);
  hammerGold.disableLighting = true;
  hammerGold.emissiveColor = Color3.FromHexString('#ffd17a');
  const materials = new Map<string, { sigil: StandardMaterial; light: StandardMaterial }>();
  const masks = new Map<string, Texture>();
  function paint(hero: HeroKit, visual: CombatAttackVisual) {
    const key = hero + '/' + visual;
    const existing = materials.get(key);
    if (existing) return existing;
    const light = new StandardMaterial(hero + ' impact light', scene);
    light.disableLighting = true;
    const frostLight =
      hero === 'froze' && (visual === 'ice' || visual === 'support')
        ? frozeCastColors[visual]
        : undefined;
    light.emissiveColor = Color3.FromHexString(frostLight ?? attackColors[visual]);
    const sigil = light.clone(hero + ' particle ink')!;
    if (frostLight) sigil.alphaMode = Constants.ALPHA_ADD;
    const sprite = appearance[hero].sprite;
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
    const ink = { sigil, light };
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
    let firePillar: ReturnType<typeof createRaidFirePillar> | undefined;
    let sectorAngle: number | undefined;
    let rain: ReturnType<typeof createArrowRain> | undefined;
    let blades: ReturnType<typeof createShadowBlades> | undefined;
    let lightning: LinesMesh | undefined;
    let swordCut: Mesh | undefined;
    let groundLight: Mesh | undefined;
    let slamOrigin: CombatPoint | undefined;
    const parts = [stamp, flare, ring, ...shards];
    function hide() {
      slamOrigin = undefined;
      for (const part of parts) part.setEnabled(false);
      sector?.setEnabled(false);
      firePillar?.hide();
      swordCut?.setEnabled(false);
      groundLight?.setEnabled(false);
      rain?.hide();
      blades?.hide();
      lightning?.dispose();
      lightning = undefined;
    }
    for (const part of parts) part.isPickable = false;
    hide();
    function draw(
      cue: CombatAction,
      age: number,
      view: CombatView,
      subtick: number,
      delay: number,
      roadTick: number,
      reducedMotion: boolean,
    ) {
      const { hero, skill, fx } = cue;
      const art = appearance[heroKit(hero)];
      if (cue.lines?.length && !lightning) {
        const lines = cue.lines.map(({ from, to }) => {
          const dx = to.x - from.x,
            dz = to.z - from.z;
          return [
            new Vector3(from.x, 1.45, from.z),
            new Vector3(from.x + dx * 0.34 + dz * 0.03, 1.68, from.z + dz * 0.34 - dx * 0.03),
            new Vector3(from.x + dx * 0.66 - dz * 0.03, 1.33, from.z + dz * 0.66 + dx * 0.03),
            new Vector3(to.x, 1.45, to.z),
          ];
        });
        lightning = MeshBuilder.CreateLineSystem('Jade lightning', { lines }, scene);
        lightning.color = new Color3(0.55, 0.9, 1);
        lightning.isPickable = false;
      }
      if (cue.phase === 'dash' && art.dashTrail === 'shadowBlades') {
        const runner = view.runners[cue.slot]!;
        blades ??= createShadowBlades(scene);
        if (runner.respawn || actionLocked(runner)) blades.hide();
        else
          blades.draw(
            actorPosition(runner, subtick, roadTick < view.tick + subtick),
            Math.atan2(cue.to.x - cue.from.x, cue.to.z - cue.from.z),
            age,
          );
        return;
      }
      const lunge = fx === 'swiftLunge' && cue.phase === 'dash';
      const arrival = cue.motionImpact === 'pending' ? undefined : cue.motionImpact;
      const impact = arrival
        ? groundPointAfter(arrival.point, Math.max(0, roadTick - arrival.tick))
        : undefined;
      if ((fx === 'weaponSweep' || lunge) && !hasBladeTrail(hero)) {
        swordCut ??= createBladeWave(scene, 'melee sword trail', new Color3(1, 0.81, 0.48));
        const runner = view.runners[cue.slot]!;
        const point = impact ?? actorPosition(runner, subtick, roadTick < view.tick + subtick);
        const phase = age / 12;
        const facing = cue.facing ?? Math.atan2(cue.to.x - cue.from.x, cue.to.z - cue.from.z);
        const direction = (cue.comboStep ?? 0) % 2 ? -1 : 1;
        swordCut.setEnabled(!runner.respawn && !actionLocked(runner) && phase >= 0 && phase < 1);
        swordCut.rotation.set(0.16, facing + direction * (phase - 0.5) * 2.8, direction * 0.28);
        swordCut.position.set(
          point.x,
          0.85 + (arrival?.height ?? combatantHeight(runner, subtick)),
          point.z,
        );
        swordCut.scaling.set(1.6, 1, 2.5);
        swordCut.visibility = Math.max(0, 1 - phase * phase);
      } else swordCut?.setEnabled(false);
      // Swift cuts on arrival. The caster and sword already show both phases of the lunge.
      if (lunge) return;
      const kind = cue.aimKind;
      const roadMotion = cue.phase === 'dash';
      const roadAge = Math.max(0, roadTick - cue.tick);
      const afterContact = Math.max(0, roadAge - delay);
      let from = roadMotion ? groundPointAfter(cue.from, afterContact) : cue.from;
      let to =
        roadMotion || kind === 'field' || kind === 'leap'
          ? groundPointAfter(cue.to, roadAge)
          : cue.to;
      if (impact) {
        from = to = impact;
      } else if (isFullMoonSpin(cue)) {
        // The Full Moon finisher is a sweep around the runner as the road passes underneath.
        from = to = actorPosition(view.runners[cue.slot]!, subtick, roadTick < view.tick + subtick);
      } else if (fx === 'hammerSlam') {
        // Use the caster's position on the contact tick. If a frame skipped over it,
        // interpolate from the cast position to the latest sim position.
        if (!slamOrigin) {
          const runner = view.runners[cue.slot]!;
          const fraction = delay / (view.tick - cue.tick);
          slamOrigin = {
            x: from.x + (runner.x - from.x) * fraction,
            z: from.z + (runner.z - from.z) * fraction,
          };
        }
        to = groundPointAfter(cue.impactOrigin ?? slamOrigin, afterContact);
      } else if (cue.footprint && kind === 'pulse' && !roadMotion) {
        from = groundPointAfter(from, afterContact);
        to = groundPointAfter(to, afterContact);
      }
      const t = age / lifetime(cue);
      const strength = skill === 3 ? 1.75 : skill === 'basic' ? 0.65 : 1;
      const radius = cue.footprint?.radius ?? strength;
      const footprintRadius = cue.footprint?.radius ?? 0;
      if (fx === 'arrowRain') {
        const palette = longshotArrowPalette(scene);
        ring.material = palette.skill;
        ring.position.set(to.x, 0.07, to.z);
        ring.scaling.set(radius, 0.35, radius);
        ring.visibility = 0.3 * Math.min(1, (1 - t) * 4);
        ring.setEnabled(true);
        rain ??= createArrowRain(scene, palette.skill, palette.wake);
        rain.draw(to, radius, age, cue.fieldTicks ?? lifetime(cue), cue.id, reducedMotion);
        return;
      }
      const { sigil, light } = paint(heroKit(hero), cue.visual);
      const area = kind === 'field' || kind === 'leap' || kind === 'pulse';
      const healing = kind === 'ward';
      const direct = skill === 'basic' || cue.attackKind === 'direct';
      const impactTime =
        impact || delay || area || healing || direct || art.particles === 'heavy' ? 0 : 0.48;
      const burst = Math.max(0, (t - impactTime) / (1 - impactTime));
      const halfAngle = cue.footprint?.halfAngle;
      if (fx === 'firePillar') {
        firePillar ??= createRaidFirePillar(scene, fire);
        firePillar.draw(
          to,
          radius,
          age - ((cue.fieldImpactTick ?? cue.tick) - cue.tick),
          reducedMotion,
        );
        return;
      }
      if (fx === 'hammerThrow' && arrival && impact) {
        ring.material = hammerGold;
        ring.position.set(to.x, 0.1, to.z);
        ring.scaling.set(radius, 1, radius);
        ring.visibility = 0.8 * (1 - t) ** 3;
        ring.setEnabled(true);
        flare.material = raidLightMaterial(scene, '#ffde8b', 'glint');
        flare.position.set(to.x, arrival.height, to.z);
        flare.scaling.setAll(3.6 - 1.5 * t);
        flare.visibility = (reducedMotion ? 0.5 : 0.95) * (1 - t) ** 5;
        flare.setEnabled(true);
        return;
      }
      const ringSize = radius * Math.min(1, 0.18 + burst * 4);
      const fade = Math.min(1, (1 - t) * 4);
      const angle = tau * t;
      // Keep the feathered light inside the footprint and anchored to the same patch of road.
      if (
        !reducedMotion &&
        cue.attackKind === 'field' &&
        (cue.visual === 'fire' || cue.visual === 'poison' || cue.visual === 'magic')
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
        groundLight.material = raidLightMaterial(
          scene,
          attackColors[cue.visual],
          haze ? 'haze' : 'halo',
        );
        groundLight.position.set(to.x, 0.065, to.z);
        groundLight.rotation.y = haze ? 0.28 * Math.sin(age * 0.12 + cue.slot) : 0;
        const diameter = radius * (1.4 + 0.35 * swell);
        groundLight.scaling.set(diameter, 1, diameter);
        groundLight.visibility = (0.18 + 0.18 * swell) * fade;
        groundLight.setEnabled(true);
      } else groundLight?.setEnabled(false);
      stamp.setEnabled(halfAngle === undefined && (area || skill === 3));
      stamp.material = flare.material = sigil;
      flare.visibility = 1;
      ring.visibility = footprintRadius ? 0.65 * fade : 1;
      stamp.position.set(to.x, 0.08, to.z);
      stamp.rotation.y = art.particles === 'vortex' ? angle : cue.slot * 0.7;
      stamp.scaling.setAll(2 * ringSize * fade);
      ring.material = light;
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
        sector.position.set(from.x, 0.1, from.z);
        sector.rotation.y = cue.facing ?? 0;
        sector.scaling.setAll(radius);
        sector.alpha = 0.7 * fade;
        sector.setEnabled(true);
      } else sector?.setEnabled(false);
      ring.position.set(
        to.x,
        footprintRadius ? 0.1 : healing ? 0.25 + t * 1.6 : 0.1 + 0.04 * Math.sin(angle),
        to.z,
      );
      const boundary = footprintRadius || ringSize * fade;
      ring.scaling.set(boundary, 1, boundary);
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
      const y = arrival ? 0.9 + arrival.height : cue.fromY + (cue.toY - cue.fromY) * travel;
      flare.position.set(x, area ? 0.4 : y, z);
      flare.scaling.setAll((0.5 + Math.sin(Math.PI * t) * 1.8) * strength * fade);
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
            (area ? 0.13 : y) + (spiral ? phase : Math.sin(Math.PI * t)) * strength,
            z + Math.sin(sweep) * spread,
          );
          shard.rotation.set(0, -sweep, art.particles === 'heavy' ? -1.2 : -0.48);
          shard.scaling.set(strength, (area ? 0.72 : 0.39) * strength, strength).scaleInPlace(fade);
        }
      }
    }
    return { draw, hide };
  }
  const active = new Map<number, ReturnType<typeof allocate>>();
  const pool: ReturnType<typeof allocate>[] = [];
  const areaRims: Mesh[] = [];
  const drawFlyingShots = createFlyingShots(
    scene,
    (kit, skill) => paint(kit, combatAttackEffect(kit, skill).visual).light,
    homing,
  );
  let match: CombatView | undefined;
  return (
    view: CombatView,
    subtick: number,
    outfits: readonly (string | undefined)[] = [],
    localTeam: Team = 0,
    reducedMotion = false,
    roadTick = view.tick + subtick,
    positions = view.runners.map((runner) =>
      actorPosition(runner, subtick, roadTick < view.tick + subtick),
    ),
  ) => {
    drawDashWind(view, subtick);
    drawDrizzGrasp(view, subtick, localTeam, reducedMotion, roadTick);
    drawTurrets(view, subtick, outfits, roadTick, reducedMotion, localTeam);
    drawAirArrows(view, subtick, roadTick, reducedMotion);
    drawSwiftDagger(view, subtick, roadTick);
    drawIgnition(view, subtick, roadTick);
    drawHits(view, subtick, localTeam, reducedMotion, roadTick);
    const now = view.tick + subtick;
    let rimCount = 0;
    function drawAreaRim(
      center: CombatPoint,
      radius: number,
      hero: HeroId,
      visual: CombatAttackVisual,
      opacity: number,
    ) {
      const rim = (areaRims[rimCount++] ??= MeshBuilder.CreateTorus(
        'combat area rim',
        { diameter: 2, thickness: 0.035, tessellation: 40 },
        scene,
      ));
      rim.position.set(center.x, 0.09, center.z);
      rim.scaling.set(radius, 1, radius);
      rim.material = paint(heroKit(hero), visual).light;
      rim.visibility = opacity;
      rim.isPickable = false;
      rim.setEnabled(true);
    }
    for (const impact of view.areaImpacts ?? []) {
      const runner = view.runners[impact.slot]!;
      const age = (now - impact.tick) / runner.tickRate;
      if (age < 0 || age >= 0.3) continue;
      const visual = combatAttackEffect(runner.hero, impact.skill).visual;
      drawAreaRim(
        groundPointAfter(impact, Math.max(0, roadTick - impact.tick)),
        impact.radius,
        runner.hero,
        visual,
        0.65 * (1 - age / 0.3),
      );
    }
    for (const runner of view.runners) {
      const spin = runner.spin;
      if (
        !spin ||
        runner.respawn ||
        (runner.team !== localTeam && (runner.heroView.concealedUntil ?? 0) > view.tick)
      )
        continue;
      const visual = combatAttackEffect(runner.hero, spin.skill).visual;
      drawAreaRim(positions[runner.slot]!, spin.radius, runner.hero, visual, 0.48);
    }
    for (let i = rimCount; i < areaRims.length; i++) areaRims[i]!.setEnabled(false);
    drawFlyingShots(view, subtick, reducedMotion);
    const visible = view.actions.filter((cue) => {
      const delay = contactDelay(cue);
      const contact = cue.tick + delay;
      const finisher = isFullMoonSpin(cue);
      const runner = view.runners[cue.slot]!;
      return (
        now >= contact &&
        now - contact < lifetime(cue) &&
        now < (cue.cancelledAt ?? Infinity) &&
        !(
          finisher &&
          (!runner.heroView.rootedTicks || (runner.stunned && !runner.jumping && !runner.leap))
        ) &&
        !(
          delay &&
          cue.releaseTick === undefined &&
          !cue.motionImpact &&
          interruptedBeforeContact(view, cue, contact)
        ) &&
        cue.fx !== 'custom' &&
        !(cue.fx === 'trackingDagger' && cue.hero === 'swift') &&
        !(cue.fx === 'hammerThrow' && !cue.motionImpact) &&
        !(cue.fx === 'hammerSlam' && cue.releaseTick !== undefined && !cue.impactOrigin) &&
        !cue.projectile &&
        !(cue.fx === 'dashOnly' && cue.phase === 'dash') &&
        !(
          cue.skill !== 'basic' &&
          appearance[heroKit(cue.hero)].spinClip ===
            (['pulse', 'bolt', 'field', 'fury'] as const)[cue.skill]
        ) &&
        !(
          cue.phase === 'dash' &&
          appearance[heroKit(cue.hero)].dashClip &&
          !appearance[heroKit(cue.hero)].dashTrail
        ) &&
        cue.attackKind !== 'projectile' &&
        cue.attackKind !== 'lockedProjectile'
      );
    });
    for (const [id, fx] of active) {
      if (match?.actions === view.actions && visible.some((cue) => cue.id === id)) continue;
      fx.hide();
      pool.push(fx);
      active.delete(id);
    }
    match = view;
    for (const cue of visible) {
      const delay = contactDelay(cue);
      const contact = cue.tick + delay;
      const fx = active.get(cue.id) ?? pool.pop() ?? allocate();
      active.set(cue.id, fx);
      fx.draw(cue, now - contact, view, subtick, delay, roadTick, reducedMotion);
    }
    drawJadeOrb(view, positions, subtick);
    drawQuarryMarks(view, positions, subtick, barHeight);
    drawHealing(view, positions, subtick, localTeam, barHeight, reducedMotion, roadTick);
    drawFroze(view, positions, subtick, localTeam, reducedMotion);
    drawHammer(view, subtick, reducedMotion);
    drawStatus(view, positions, subtick, localTeam, barHeight, reducedMotion);
  };
}
