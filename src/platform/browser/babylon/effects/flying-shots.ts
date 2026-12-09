import type { CombatView } from '#game/combat/combat-match.ts';
import {
  Color3,
  FresnelParameters,
  MeshBuilder,
  Quaternion,
  StandardMaterial,
  Vector3,
  type Mesh,
  type Scene,
} from '@babylonjs/core';
import { heroKit, type HeroKit } from '#game/heroes/hero-id.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import { feetHeight } from '#game/combat/combat-floor.ts';
import {
  createFxHomingSampler,
  currentActorPosition,
  flatFxGround,
  fxTraceHeight,
  type FxGround,
  type FxActorPosition,
} from '#presentation/combat/effects/effect-space.ts';
import {
  basicReleaseLight,
  projectileReleaseLight,
  sampleBurstLight,
} from '#presentation/combat/effects/burst-light.ts';
import { sampleChargeWind } from '#presentation/combat/effects/status/charge-wind.ts';
import { arrowColors, elementLook, heroFx, skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { OrbFlightStyle } from '#content/combat/hero-fx/types.ts';
import { skillKeys } from '#game/combat/skills/skill-rule.ts';
import {
  homingWakeLights,
  orbFlightLights,
  projectileAdvance,
  shotElement,
  visibleProjectileTrace,
} from '#presentation/combat/projectile-view.ts';
import { createArrow } from './arrow.ts';
import { createDrizzHand } from './heroes/drizz/drizz-hand.ts';
import { createDrizzMist } from './heroes/drizz/drizz-mist.ts';
import { longshotArrowPalette } from './heroes/longshot/arrow-palette.ts';
import { createFlightLights } from './flight-lights.ts';
import { createChargeWind } from './charge-wind.ts';
import { lightSpriteMaterial, prepareLightSprite } from './light-sprite.ts';
import { effectMaterial } from '@run-and-raid/engine-driver-babylon/effect-material.ts';

// The original skill icons show a dark sphere with a violet rim and a hot orange fireball.
function orbMaterial(scene: Scene, name: string, rim: string, center: string) {
  const material = new StandardMaterial(name, scene);
  material.disableLighting = true;
  material.emissiveColor = Color3.White();
  material.emissiveFresnelParameters = new FresnelParameters({
    leftColor: Color3.FromHexString(rim),
    rightColor: Color3.FromHexString(center),
    power: 3,
  });
  return material;
}

const arrowHeight = 0.95;

function createLongshotLaser(scene: Scene) {
  const palette = longshotArrowPalette(scene);
  const line = (name: string, material: StandardMaterial) => {
    const mesh = MeshBuilder.CreateBox(name, { size: 1 }, scene);
    mesh.isPickable = false;
    material.disableLighting = true;
    material.disableDepthWrite = true;
    mesh.material = material;
    return mesh;
  };
  return {
    core: line('Longshot laser trail', palette.laser),
    glow: line('Longshot laser halo', palette.laserGlow),
  };
}

export function createFlyingShots(
  scene: Scene,
  light: (kit: HeroKit, skill: Skill) => StandardMaterial,
  homing = createFxHomingSampler(),
  actorPosition: FxActorPosition = currentActorPosition,
  groundAt: FxGround = flatFxGround,
) {
  const bodies: Mesh[] = [],
    arrows: Mesh[] = [],
    basics: Mesh[] = [],
    basicRounds: Mesh[] = [];
  const lights = createFlightLights(scene, 'orb flight light');
  const basicLights = createFlightLights(scene, 'basic flight light');
  const basicWakes = createFlightLights(scene, 'basic flight wake');
  const arrowWake = createFlightLights(scene, 'Longshot arrow wake');
  const releaseLights = createFlightLights(scene, 'projectile release light');
  const chargeWind = createChargeWind(scene);
  const down = Vector3.Down();
  const direction = new Vector3();
  const basicInks = new Map<string, StandardMaterial>();
  const homingInks = new Map<string, StandardMaterial>();
  const homingRounds: Mesh[] = [];
  const handMist = createDrizzMist(scene, 'Drizz flying hand mist');
  const hands: ReturnType<typeof createDrizzHand>[] = [];
  const lasers: ReturnType<typeof createLongshotLaser>[] = [];
  let arrowSource: Mesh | undefined;
  const orbInks = new WeakMap<OrbFlightStyle, StandardMaterial>();
  let brass: StandardMaterial | undefined;

  return (view: CombatView, subtick: number, reducedMotion = false) => {
    let bodyCount = 0,
      arrowCount = 0,
      basicCount = 0,
      basicRoundCount = 0,
      homingCount = 0,
      handCount = 0,
      laserCount = 0;
    const active = view.projectiles,
      ended = view.endedProjectiles;
    const now = view.tick + subtick;
    for (const recorded of view.homingShots) {
      const { shot, point: position } = homing.frame(recorded, view.combatants, view.tick, subtick);
      if (shot.skill === 'basic') {
        const kit = heroKit(shot.hero);
        const basic = heroFx(kit).basic;
        const release = basicReleaseLight(kit, now - shot.launchTick, reducedMotion);
        if (release) {
          const { x, z, height } = shot.origin;
          releaseLights.draw(
            x,
            height,
            z,
            release.width,
            release.opacity,
            lightSpriteMaterial(
              scene,
              release.color,
              release.pattern,
              release.roughness,
              release.texture,
            ),
            { rotation: release.rotation },
          );
        }

        if (shot.impactTick === null) {
          const flight = basic?.flightLight;
          if (flight)
            basicLights.draw(
              position.x,
              position.height,
              position.z,
              flight.width,
              flight.opacity,
              lightSpriteMaterial(scene, flight.color, flight.pattern, flight.roughness),
            );
          const wake = basic?.flightWake;
          if (wake && !reducedMotion) {
            const ink = lightSpriteMaterial(scene, wake.color, wake.pattern, wake.roughness);
            for (const light of homingWakeLights(wake, shot.previous, position))
              basicWakes.draw(light.x, light.y, light.z, light.width, light.opacity, ink);
          }
        }
        const target =
          shot.launchTick === view.tick
            ? (homing.aim(shot, view.combatants, view.tick, subtick) ?? position)
            : position;
        direction.set(
          target.x - shot.previous.x,
          target.height - shot.previous.height,
          target.z - shot.previous.z,
        );
        if (!direction.lengthSquared()) direction.set(0, 0, 1);
        const colors = arrowColors(kit, shotElement(view.combatants, shot));
        if (colors) {
          arrowSource ??= createArrow(scene);
          const arrow = (basics[basicCount++] ??= arrowSource.clone('Longshot basic arrow'));
          arrow.material = longshotArrowPalette(scene, colors).basic;
          arrow.position.set(position.x, position.height, position.z);
          Quaternion.FromUnitVectorsToRef(
            down,
            direction.normalize(),
            (arrow.rotationQuaternion ??= Quaternion.Identity()),
          );
          arrow.setEnabled(true);
        } else {
          const body = (basicRounds[basicRoundCount++] ??= MeshBuilder.CreateSphere(
            'basic projectile',
            { diameter: 1, segments: 12 },
            scene,
          ));
          const bullet = basic?.weaponImpact === 'bullet';
          // A shot laid over with an element takes the element's colour.
          const element = shotElement(view.combatants, shot);
          const inkKey = element ? kit + ':' + element : kit;
          let ink = basicInks.get(inkKey);
          if (!ink) {
            ink = effectMaterial(
              scene,
              inkKey + ' basic projectile',
              element
                ? elementLook(element).color
                : (basic?.projectileColor ?? (bullet ? '#ffce78' : heroFx(kit).tint)),
              0.7,
            );
            basicInks.set(inkKey, ink);
          }
          body.material = ink;
          body.isPickable = false;
          body.position.set(position.x, position.height, position.z);
          const size = basic?.projectileSize;
          if (size) body.scaling.set(size.x, size.y, size.z);
          else body.scaling.set(0.24, 0.24, bullet ? 0.5 : 0.28);
          body.rotation.set(
            size ? -Math.atan2(direction.y, Math.hypot(direction.x, direction.z)) : 0,
            Math.atan2(direction.x, direction.z),
            0,
          );
          body.setEnabled(true);
        }
      } else {
        const fx = skillFx(`${shot.hero}:${skillKeys[shot.skill]}`);
        const flight = fx?.homingFlight;
        if (!flight) continue;
        if (shot.impactTick === null && fx.contactLight?.texture)
          prepareLightSprite(scene, fx.contactLight.texture);
        const release =
          fx.releaseLight &&
          sampleBurstLight(fx.releaseLight, now - shot.launchTick, reducedMotion);
        if (release) {
          const { x, z, height } = shot.origin;
          releaseLights.draw(
            x,
            height,
            z,
            release.width,
            release.opacity,
            lightSpriteMaterial(
              scene,
              release.color,
              release.pattern,
              release.roughness,
              release.texture,
            ),
            { rotation: release.rotation },
          );
        }
        if (shot.impactTick !== null) continue;
        const { x, z, height } = position;
        const round = (homingRounds[homingCount++] ??= MeshBuilder.CreateSphere(
          'skill homing projectile',
          { diameter: 1, segments: 12 },
          scene,
        ));
        let ink = homingInks.get(flight.color);
        if (!ink) {
          ink = effectMaterial(scene, 'skill homing projectile', flight.color, 0.14);
          homingInks.set(flight.color, ink);
        }
        round.material = ink;
        round.isPickable = false;
        round.position.set(x, height, z);
        round.scaling.set(flight.size.x, flight.size.y, flight.size.z);
        round.setEnabled(true);
        const halo = flight.halo;
        if (halo)
          lights.draw(
            x,
            height,
            z,
            halo.width,
            halo.opacity,
            lightSpriteMaterial(scene, halo.color, halo.pattern, halo.roughness),
          );
      }
    }
    for (const cue of view.actions) {
      const trace = cue.flightTrace;
      chargeWind.draw(sampleChargeWind(view, cue, subtick, reducedMotion, actorPosition, groundAt));
      const release = projectileReleaseLight(cue, now, reducedMotion);
      if (release)
        releaseLights.draw(
          release.origin.x,
          groundAt(release.origin.x, release.origin.z) + release.height,
          release.origin.z,
          release.width,
          release.opacity,
          lightSpriteMaterial(
            scene,
            release.color,
            release.pattern,
            release.roughness,
            release.texture,
          ),
          { rotation: release.rotation },
        );
      if (
        trace &&
        cue.skill !== 'basic' &&
        heroFx(heroKit(cue.hero)).skills?.[skillKeys[cue.skill]]?.shotDraw?.beam
      ) {
        const sample = visibleProjectileTrace(trace, now);
        if (sample) {
          const { length, opacity } = sample;
          const laser = (lasers[laserCount++] ??= createLongshotLaser(scene));
          const { core, glow } = laser;
          core.position.set(
            trace.from.x + trace.dx * length * 0.5,
            fxTraceHeight(trace.from, groundAt, arrowHeight),
            trace.from.z + trace.dz * length * 0.5,
          );
          core.rotation.y = Math.atan2(trace.dx, trace.dz);
          core.scaling.set(0.045, 0.045, length);
          core.visibility = opacity;
          core.setEnabled(true);
          glow.position.copyFrom(core.position);
          glow.rotation.y = core.rotation.y;
          glow.scaling.set(0.15, 0.15, length);
          glow.visibility = opacity * 0.32;
          glow.setEnabled(true);
        }
      }
      const flash =
        cue.skill === 'basic'
          ? undefined
          : heroFx(cue.hero)?.skills?.[skillKeys[cue.skill]]?.chargeFlash;
      if (!flash || cue.releaseTick === undefined) continue;
      if (cue.cancelledAt !== undefined && cue.cancelledAt <= now) continue;
      const combatant = view.combatants[cue.slot];
      if (!combatant || combatant.respawn) continue;
      const sinceRelease = now - cue.releaseTick;
      if (sinceRelease >= 3) continue;
      const charging = sinceRelease < 0;
      const progress = (now - cue.tick) / (cue.releaseTick - cue.tick);
      const intensity = charging ? 0.28 + 0.42 * progress : 1 - sinceRelease / 3;
      const yaw = Math.atan2(cue.to.x - cue.from.x, cue.to.z - cue.from.z);
      lights.draw(
        combatant.x + 0.65 * Math.sin(yaw),
        feetHeight(combatant, subtick) + 1.25,
        combatant.z + 0.65 * Math.cos(yaw),
        charging ? 0.4 + 0.28 * progress : 1.2,
        intensity,
        lightSpriteMaterial(scene, flash.color),
      );
    }
    for (let i = 0; i < active.length + ended.length; i++) {
      const p = active[i] ?? ended[i - active.length]!;
      const kit = heroKit(p.hero);
      const fx = heroFx(kit).skills?.[skillKeys[p.skill]];
      const form = fx?.projectile;
      const advance = projectileAdvance(p, subtick);
      const x = p.x + p.dx * advance,
        z = p.z + p.dz * advance,
        yaw = Math.atan2(p.dx, p.dz);
      // A blade wave is drawn from the frame, the same in every renderer.
      if (fx?.bladeWave) continue;
      if (form === 'arrow') {
        arrowSource ??= createArrow(scene);
        const arrow = (arrows[arrowCount++] ??= arrowSource.clone('raid flying arrow'));
        arrow.setEnabled(true);
        const colors = arrowColors(kit, shotElement(view.combatants, p));
        const palette = colors ? longshotArrowPalette(scene, colors) : undefined;
        const ultimate = !!palette && !!fx?.shotDraw?.color;
        arrow.material = ultimate ? palette!.ultimate : (palette?.skill ?? light(kit, p.skill));
        arrow.position.set(x, p.height ?? arrowHeight, z);
        arrow.rotation.set(-Math.PI / 2, yaw, 0);
        // Keep the shaft and arrowhead readable when the point is facing the chase camera.
        if (palette) {
          const volley = fx?.arrowVolley;
          arrow.scaling.set(volley?.width ?? 1, volley?.length ?? 1, volley?.width ?? 1);
          if (!reducedMotion && p.remaining > 0) {
            const trail = Math.min(
              volley?.wake.length ?? 0.7,
              p.attack.flight.reach - p.remaining + advance,
            );
            if (trail > 0 || ultimate)
              arrowWake.draw(
                x - p.dx * trail,
                p.height ?? arrowHeight,
                z - p.dz * trail,
                volley?.wake.width ?? (ultimate ? 1.28 : 0.48),
                volley?.wake.opacity ?? (ultimate ? 0.9 : 0.65),
                ultimate ? palette.ultimateWake : palette.wake,
              );
          }
        } else {
          const size = p.skill === 3 ? 1.6 : 1;
          arrow.scaling.set(2.2 * size, size, 2.2 * size);
        }
        continue;
      }
      if (form === 'hand') {
        const hand = (hands[handCount++] ??= createDrizzHand(scene));
        if (hand.draw(p.hero, x, z, yaw, p.height ?? 1)) {
          if (!reducedMotion)
            handMist.draw(
              x,
              p.height ?? 1,
              z,
              yaw,
              p.attack.flight.reach - p.remaining + advance,
              view.tick + subtick,
            );
          continue;
        }
      }
      const body = (bodies[bodyCount++] ??= MeshBuilder.CreateSphere(
        'raid projectile',
        { diameter: 1, segments: 12 },
        scene,
      ));
      body.isPickable = false;
      body.setEnabled(true);
      const style = fx?.orbFlight;
      body.position.set(x, p.height ?? style?.height ?? 1, z);
      body.rotation.y = yaw;
      if (style) {
        const { name, size, rim, center } = style;
        body.scaling.set(size.x, size.y, size.z);
        let material = orbInks.get(style);
        if (!material) {
          material = orbMaterial(scene, name, rim, center);
          orbInks.set(style, material);
        }
        body.material = material;
        const camera = scene.activeCamera;
        const viewer = camera && {
          eye: camera.globalPosition,
          look: camera.globalPosition.add(camera.getForwardRay(1).direction),
        };
        for (const sample of orbFlightLights(
          style,
          p,
          { x, z },
          advance,
          now,
          reducedMotion,
          viewer ?? undefined,
        ))
          lights.draw(
            sample.x,
            sample.y,
            sample.z,
            sample.width,
            sample.opacity,
            lightSpriteMaterial(scene, sample.color, sample.pattern, sample.roughness),
            // A light with a grain lies along the flight in the picture.
            'rotation' in sample ? { rotation: sample.rotation } : undefined,
          );
      } else if (form === 'pellet' || form === 'slug') {
        const width = form === 'slug' ? 0.38 : 0.24;
        body.scaling.set(width, width, form === 'slug' ? 1.25 : 0.65);
        body.material = brass ??= effectMaterial(scene, 'Vallet shot', '#FFCE78', 0.75);
      } else {
        body.scaling.set(0.32, 0.32, 0.7);
        body.material = light(kit, p.skill);
      }
    }
    lights.end();
    basicLights.end();
    basicWakes.end();
    arrowWake.end();
    releaseLights.end();
    for (let i = homingCount; i < homingRounds.length; i++) homingRounds[i]!.setEnabled(false);
    chargeWind.end();
    handMist.end();
    for (let i = bodyCount; i < bodies.length; i++) bodies[i]!.setEnabled(false);
    for (let i = arrowCount; i < arrows.length; i++) arrows[i]!.setEnabled(false);
    for (let i = basicCount; i < basics.length; i++) basics[i]!.setEnabled(false);
    for (let i = basicRoundCount; i < basicRounds.length; i++) basicRounds[i]!.setEnabled(false);
    for (let i = handCount; i < hands.length; i++) hands[i]!.hide();
    for (let i = laserCount; i < lasers.length; i++) {
      lasers[i]!.core.setEnabled(false);
      lasers[i]!.glow.setEnabled(false);
    }
  };
}
