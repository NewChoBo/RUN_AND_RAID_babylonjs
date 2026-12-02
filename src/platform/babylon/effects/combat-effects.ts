import type { CombatView } from '#game/combat/combat-match.ts';
import { actionLocked } from '#game/raid/combat/raid-control.ts';
import { attackTiming } from '#content/raid/balance/attack-timing.ts';
import { fullMoon } from '#game/heroes/kaiken/tuning.ts';
import { heroKit, type HeroKit } from '#game/raid/heroes/hero-id.ts';
import { raidAttackEffect, type RaidAttackVisual } from '#content/raid/balance/attack-effects.ts';
import type { Team } from '#game/raid/raid-view.ts';
import { appearance } from '../raid/actors/hero-appearance.ts';
import { raidSkill } from '#game/raid/heroes/hero-catalog.ts';
import { isProjectileAttack } from '#game/combat/attack-rule.ts';
import { createBladeWave } from '../raid/effects/raid-blade-wave.ts';
import { createHofTurrets } from '../../../features/raid/characters/hof/raid-hof-turrets.ts';
import { raidVisualRunnerPosition } from '../raid/arena/raid-ending-view.ts';
import { createAirArrows } from '../../../features/raid/characters/longshot/raid-air-arrows.ts';
import { longshotArrowPalette } from '../../../features/raid/characters/longshot/arrow-palette.ts';
import { createArrowRain } from './arrow-rain.ts';
import { createSwiftDaggerFx } from '../../../features/raid/characters/swift/raid-swift-dagger.ts';
import { createIgnitionFx, createFlameMaterial } from '../raid/effects/raid-ignition.ts';
import { createRaidFirePillar } from '../raid/effects/raid-fire-pillar.ts';
import { createFlyingShots } from '../raid/effects/raid-flying-shots.ts';
import { createDrizzGrasp } from '../../../features/raid/characters/drizz/raid-drizz-grasp.ts';
import { raidLightMaterial } from '../raid/effects/raid-light-sprite.ts';
import { createRaidDashWind, type DashShoulders } from '../raid/effects/raid-dash-wind.ts';
import { createShadowBlades } from '../../../features/raid/characters/kali/raid-shadow-blades.ts';
import { frozeCastColors } from '../../../features/raid/characters/froze/fx-tuning.ts';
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
} from '@babylonjs/core';
import {
  raidAimKind,
  raidRespawnTicks,
  RAID_LEAP_TICKS,
  type RaidAction,
  type RaidHero,
  type RaidPoint,
} from '#game/raid/raid-match.ts';
import { raidRunnerHeight } from '#game/raid/movement/runner-motion.ts';
import {
  attackColors,
  createRaidHitEffects,
} from '../../../features/raid/combat-feedback/raid-hit-effects.ts';

const isFullMoonSpin = (cue: RaidAction) =>
  cue.hero === 'kaiken' && cue.skill === 2 && cue.phase === 'spin';

const lifetime = (cue: RaidAction) =>
  cue.hero === 'flare' && cue.skill === 3
    ? (cue.fieldImpactTick ?? cue.tick) - cue.tick + 28
    : cue.skill !== 'basic' && raidAimKind(cue.hero, cue.skill) === 'field'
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
function contactDelay(cue: RaidAction) {
  if (cue.motionImpact === 'pending') return Infinity;
  if (cue.motionImpact) return cue.motionImpact.tick - cue.tick;
  if (cue.releaseTick !== undefined) return cue.releaseTick - cue.tick;
  if (cue.hero === 'hammer') {
    if (cue.skill === 'basic') return attackTiming.hammer.basic / (cue.basicSpeed ?? 1);
    if (cue.skill === 0) return attackTiming.hammer.slamContact;
    if (cue.skill === 1 && cue.phase === 'ground')
      return attackTiming.hammer.leapContact - RAID_LEAP_TICKS;
  }
  return cue.hero === 'kaiken' && cue.skill === 'basic'
    ? attackTiming.kaiken.basic / (cue.basicSpeed ?? 1)
    : 0;
}

function interruptedBeforeContact(
  view: CombatView,
  cue: RaidAction,
  contact: number,
  roadTick: number,
) {
  const runner = view.runners[cue.slot]!;
  if (
    runner.respawn &&
    Math.floor(roadTick) - (raidRespawnTicks(runner.deaths) - runner.respawn) <= contact
  )
    return true;
  // Hammer's leap records its action on landing. Takeoff already replaced the previous swing.
  if (runner.leap && view.tick - runner.leap.elapsed <= contact) return true;
  return view.actions.some((next) => {
    if (next.slot !== cue.slot || next.id <= cue.id || next.skill === 'basic') return false;
    const takeoff = next.hero === 'hammer' && next.skill === 1 && next.phase === 'ground';
    return next.tick - (takeoff ? RAID_LEAP_TICKS : 0) <= contact;
  });
}

/** Effects sample match ticks, so pausing, catching up and starting a rematch have no independent timers. */
interface CombatEffectsOptions {
  hasBladeTrail?: (hero: RaidHero) => boolean;
  shoulders?: (hero: RaidHero) => DashShoulders | undefined;
  groundPointAfter?: (point: RaidPoint, ticks: number) => RaidPoint;
}

export function createCombatEffects(
  scene: Scene,
  {
    hasBladeTrail = () => false,
    shoulders,
    groundPointAfter = (point) => point,
  }: CombatEffectsOptions = {},
) {
  const drawDashWind = createRaidDashWind(scene, shoulders);
  const drawDrizzGrasp = createDrizzGrasp(scene);
  const drawTurrets = createHofTurrets(scene);
  const drawAirArrows = createAirArrows(scene, groundPointAfter);
  const drawSwiftDagger = createSwiftDaggerFx(scene);
  const fire = createFlameMaterial(scene);
  const drawIgnition = createIgnitionFx(scene, fire);
  const drawHits = createRaidHitEffects(scene, fire);
  const hammerGold = new StandardMaterial('Hammer impact gold', scene);
  hammerGold.disableLighting = true;
  hammerGold.emissiveColor = Color3.FromHexString('#ffd17a');
  const materials = new Map<string, { sigil: StandardMaterial; light: StandardMaterial }>();
  const masks = new Map<string, Texture>();
  function paint(hero: HeroKit, visual: RaidAttackVisual) {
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
    let slamOrigin: RaidPoint | undefined;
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
      cue: RaidAction,
      age: number,
      view: CombatView,
      subtick: number,
      delay: number,
      roadTick: number,
      reducedMotion: boolean,
    ) {
      const { hero, skill } = cue;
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
            raidVisualRunnerPosition(runner, subtick, roadTick < view.tick + subtick),
            Math.atan2(cue.to.x - cue.from.x, cue.to.z - cue.from.z),
            age,
          );
        return;
      }
      const lunge = hero === 'swift' && skill === 1 && cue.phase === 'dash';
      const arrival = cue.motionImpact === 'pending' ? undefined : cue.motionImpact;
      const impact = arrival
        ? groundPointAfter(arrival.point, Math.max(0, roadTick - arrival.tick))
        : undefined;
      if (
        ((hero === 'rildin' && skill === 0) || (hero === 'kali' && skill === 0) || lunge) &&
        !hasBladeTrail(hero)
      ) {
        swordCut ??= createBladeWave(scene, 'melee sword trail', new Color3(1, 0.81, 0.48));
        const runner = view.runners[cue.slot]!;
        const point =
          impact ?? raidVisualRunnerPosition(runner, subtick, roadTick < view.tick + subtick);
        const phase = age / 12;
        const facing = cue.facing ?? Math.atan2(cue.to.x - cue.from.x, cue.to.z - cue.from.z);
        const direction = (cue.comboStep ?? 0) % 2 ? -1 : 1;
        swordCut.setEnabled(!runner.respawn && !actionLocked(runner) && phase >= 0 && phase < 1);
        swordCut.rotation.set(0.16, facing + direction * (phase - 0.5) * 2.8, direction * 0.28);
        swordCut.position.set(
          point.x,
          0.85 + (arrival?.height ?? raidRunnerHeight(runner, subtick)),
          point.z,
        );
        swordCut.scaling.set(1.6, 1, 2.5);
        swordCut.visibility = Math.max(0, 1 - phase * phase);
      } else swordCut?.setEnabled(false);
      // Swift cuts on arrival. The caster and sword already show both phases of the lunge.
      if (lunge) return;
      const kind = skill === 'basic' ? null : raidAimKind(hero, skill);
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
        from = to = raidVisualRunnerPosition(
          view.runners[cue.slot]!,
          subtick,
          roadTick < view.tick + subtick,
        );
      } else if (hero === 'hammer' && skill === 0) {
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
      }
      const t = age / lifetime(cue);
      const strength = skill === 3 ? 1.75 : skill === 'basic' ? 0.65 : 1;
      const radius = cue.footprint?.radius ?? strength;
      if (hero === 'longshot' && skill === 1) {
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
      const direct = skill === 'basic' || raidSkill(hero, skill).attack.kind === 'direct';
      const impactTime =
        impact || delay || area || healing || direct || art.particles === 'heavy' ? 0 : 0.48;
      const burst = Math.max(0, (t - impactTime) / (1 - impactTime));
      const halfAngle = cue.footprint?.halfAngle;
      if (hero === 'flare' && skill === 3) {
        firePillar ??= createRaidFirePillar(scene, fire);
        firePillar.draw(
          to,
          radius,
          age - ((cue.fieldImpactTick ?? cue.tick) - cue.tick),
          reducedMotion,
        );
        return;
      }
      if (hero === 'hammer' && skill === 3 && arrival && impact) {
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
      const field = kind === 'field' && skill !== 'basic' ? raidSkill(hero, skill).attack : null;
      const ringSize = radius * Math.min(1, 0.18 + burst * 4);
      const fade = Math.min(1, (1 - t) * 4);
      const angle = tau * t;
      // Keep the feathered light inside the footprint and anchored to the same patch of road.
      if (
        !reducedMotion &&
        field?.kind === 'field' &&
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
        const swell = field.pulse
          ? (1 + Math.cos((tau * age) / field.pulse.intervalTicks)) / 2
          : 1 - t;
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
      ring.visibility = flare.visibility = 1;
      stamp.position.set(to.x, 0.08, to.z);
      stamp.rotation.y = art.particles === 'vortex' ? angle : cue.slot * 0.7;
      stamp.scaling.setAll(2 * ringSize * fade);
      ring.material = light;
      ring.setEnabled(halfAngle === undefined && (area || healing || skill === 3));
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
        sector.scaling.setAll(ringSize * fade);
        sector.setEnabled(true);
      } else sector?.setEnabled(false);
      ring.position.set(to.x, healing ? 0.25 + t * 1.6 : 0.1 + 0.04 * Math.sin(angle), to.z);
      ring.scaling.set(ringSize * fade, 1, ringSize * fade);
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
  const drawFlyingShots = createFlyingShots(
    scene,
    (kit, skill) => paint(kit, raidAttackEffect(kit, skill).visual).light,
  );
  let match: CombatView | undefined;
  return (
    view: CombatView,
    subtick: number,
    outfits: readonly (string | undefined)[] = [],
    localTeam: Team = 0,
    reducedMotion = false,
    roadTick = view.tick + subtick,
  ) => {
    drawDashWind(view, subtick);
    drawDrizzGrasp(view, subtick, localTeam, reducedMotion, roadTick);
    drawTurrets(view, subtick, outfits, roadTick, reducedMotion, localTeam);
    drawAirArrows(view, subtick, roadTick, reducedMotion);
    drawSwiftDagger(view, subtick, roadTick);
    drawIgnition(view, subtick, roadTick);
    drawHits(view, subtick, localTeam, reducedMotion, roadTick);
    const now = view.tick + subtick;
    drawFlyingShots(view, subtick, reducedMotion);
    const visible = view.actions.filter((cue) => {
      const delay = contactDelay(cue);
      const contact = cue.tick + delay;
      const finisher = isFullMoonSpin(cue);
      const runner = view.runners[cue.slot]!;
      const weaponSweep =
        (cue.skill === 0 && (cue.hero === 'rildin' || cue.hero === 'kali')) || finisher;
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
          interruptedBeforeContact(view, cue, contact, roadTick)
        ) &&
        !(weaponSweep && hasBladeTrail(cue.hero)) &&
        !(heroKit(cue.hero) === 'hof' && cue.skill !== 'basic') &&
        !(heroKit(cue.hero) === 'froze' && cue.skill === 0) &&
        !(cue.hero === 'vallet' && cue.skill === 0) &&
        !(cue.hero === 'hammer' && cue.skill === 3 && !cue.motionImpact) &&
        !(
          cue.hero === 'hammer' &&
          cue.skill === 0 &&
          cue.releaseTick !== undefined &&
          !cue.impactOrigin
        ) &&
        !cue.projectile &&
        !(cue.hero === 'longshot' && cue.skill === 2) &&
        !(cue.hero === 'swift' && cue.skill === 2) &&
        !(cue.hero === 'rildin' && cue.skill === 2 && cue.phase === 'dash') &&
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
        (cue.skill === 'basic' || !isProjectileAttack(raidSkill(cue.hero, cue.skill).attack))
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
  };
}
