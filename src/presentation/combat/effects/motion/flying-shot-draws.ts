import type { Draw, ShapeDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { combatAttackEffect } from '#content/combat/attack-effects.ts';
import { arrowColors, elementLook, heroFx, skillFx } from '#content/combat/hero-fx/catalog.ts';
import { heroKit, type HeroId, type HeroKit } from '#game/heroes/hero-id.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import { skillKeys } from '#game/combat/skills/skill-rule.ts';
import { attackColor } from '../action-effects.ts';
import { arrowDraws } from '../arrow-draws.ts';
import { handDraws, handMistDraws } from './hand-draws.ts';
import { basicReleaseLight, projectileReleaseLight, sampleBurstLight } from '../burst-light.ts';
import type { CombatEffectScene } from '../combat-effect-draws.ts';
import { lightSprite, type LightInk } from '../draw-kit.ts';
import { createFxHomingSampler, flatFxGround, fxTraceHeight } from '../effect-space.ts';
import {
  homingWakeLights,
  orbFlightLights,
  projectileAdvance,
  shotElement,
  visibleProjectileTrace,
} from '../../projectile-view.ts';

/** How high a flying arrow, or a laser along its path, runs when its shot records no height. */
const arrowHeight = 0.95;
/** The colour of a shot of brass, such as a shell's pellets and slugs. */
const brass = '#ffce78';

const defaultHoming = createFxHomingSampler();

interface Turned {
  readonly yaw?: number;
  readonly pitch?: number;
  readonly surface?: ShapeDraw['surface'];
}

/** The look of the shot of a hero's skill. */
const shotFx = ({ hero, skill }: { hero: HeroId; skill: Skill | 'basic' }) =>
  skill === 'basic' ? undefined : skillFx(`${hero}:${skillKeys[skill]}`);

/** A light's look from a style that names it, with the halo pattern when it names none. */
const halo = (color: string): LightInk => ({ color, pattern: 'halo' });

/**
 * Shots in flight as draws every driver shows the same. A shot that follows its target flies as a
 * round, an arrow or the ball of its skill, with its light and wake; it flashes where it is let
 * go. A shot that flies straight is an arrow with its wake, an orb with its halo and streaked
 * wake, a brass pellet or slug, a hand trailing mist, or a body in its attack's colour. A laser
 * lingers along its path, and a charging skill gathers a light before its caster.
 */
export function flyingShotDraws(scene: CombatEffectScene): Draw[] {
  const { view, subtick, reducedMotion } = scene;
  const groundAt = scene.groundAt ?? flatFxGround;
  const homing =
    scene.homing ??
    (scene.groundAt ? createFxHomingSampler(undefined, undefined, groundAt) : defaultHoming);
  const now = view.tick + subtick;
  const draws: Draw[] = [];
  const at = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
  /** A body of light, `size` across and along its flight, turned by `yaw` and `pitch`. */
  function body(
    center: Vec3,
    size: Vec3,
    color: string,
    { yaw = 0, pitch = 0, surface = 'flat' }: Turned = {},
  ) {
    draws.push({
      kind: 'shape',
      shape: 'sphere',
      center,
      size,
      yaw,
      pitch,
      surface,
      ink: { color, opacity: 1 },
    });
  }
  /** The colour of a skill's plain light, the colour of its attack. */
  const attackLight = (kit: HeroKit, skill: Skill) =>
    attackColor(kit, combatAttackEffect(kit, skill).visual);
  /** The colour of a hero's plain arrow: its own shaft colour, unless a power paints it. */
  const basicArrow = (kit: HeroKit, colors: NonNullable<ReturnType<typeof arrowColors>>) =>
    colors === heroFx(kit).arrowColors
      ? (heroFx(kit).basic?.projectileColor ?? colors.basic)
      : colors.basic;

  for (const recorded of view.homingShots) {
    const { shot, point } = homing.frame(recorded, view.combatants, view.tick, subtick);
    if (shot.skill === 'basic') {
      const kit = heroKit(shot.hero);
      const basic = heroFx(kit).basic;
      const release = basicReleaseLight(kit, now - shot.launchTick, reducedMotion);
      if (release)
        draws.push(
          ...lightSprite(
            at(shot.origin.x, shot.origin.height, shot.origin.z),
            release.width,
            release.opacity,
            release,
            { rotation: release.rotation ?? 0, texture: release.texture },
          ),
        );
      if (shot.impactTick === null) {
        const flight = basic?.flightLight;
        if (flight)
          draws.push(
            ...lightSprite(
              at(point.x, point.height, point.z),
              flight.width,
              flight.opacity,
              flight,
            ),
          );
        const wake = basic?.flightWake;
        if (wake && !reducedMotion)
          for (const light of homingWakeLights(wake, shot.previous, point))
            draws.push(
              ...lightSprite(at(light.x, light.y, light.z), light.width, light.opacity, wake),
            );
      }
      const target =
        shot.launchTick === view.tick
          ? (homing.aim(shot, view.combatants, view.tick, subtick) ?? point)
          : point;
      let direction = at(
        target.x - shot.previous.x,
        target.height - shot.previous.height,
        target.z - shot.previous.z,
      );
      if (!direction.x && !direction.y && !direction.z) direction = at(0, 0, 1);
      const tip = at(point.x, point.height, point.z);
      const element = shotElement(view.combatants, shot);
      const colors = arrowColors(kit, element);
      if (colors) {
        // A plain arrow is wood and steel: lit by the stage, not glowing.
        draws.push(...arrowDraws(tip, direction, basicArrow(kit, colors), 1, { surface: 'lit' }));
        continue;
      }
      const bullet = basic?.weaponImpact === 'bullet';
      // A shot laid over with an element takes the element's colour.
      const color = element
        ? elementLook(element).color
        : (basic?.projectileColor ?? (bullet ? brass : heroFx(kit).tint));
      const size = basic?.projectileSize;
      body(tip, size ?? at(0.24, 0.24, bullet ? 0.5 : 0.28), color, {
        yaw: Math.atan2(direction.x, direction.z),
        pitch: size ? -Math.atan2(direction.y, Math.hypot(direction.x, direction.z)) : 0,
      });
      continue;
    }
    const fx = skillFx(`${shot.hero}:${skillKeys[shot.skill]}`);
    const flight = fx?.homingFlight;
    if (!flight) continue;
    const release =
      fx.releaseLight && sampleBurstLight(fx.releaseLight, now - shot.launchTick, reducedMotion);
    if (release)
      draws.push(
        ...lightSprite(
          at(shot.origin.x, shot.origin.height, shot.origin.z),
          release.width,
          release.opacity,
          release,
          { rotation: release.rotation ?? 0, texture: release.texture },
        ),
      );
    if (shot.impactTick !== null) continue;
    const center = at(point.x, point.height, point.z);
    body(center, flight.size, flight.color, { surface: 'lit' });
    if (flight.halo)
      draws.push(...lightSprite(center, flight.halo.width, flight.halo.opacity, flight.halo));
  }

  for (const cue of view.actions) {
    const release = projectileReleaseLight(cue, now, reducedMotion);
    if (release)
      draws.push(
        ...lightSprite(
          at(
            release.origin.x,
            groundAt(release.origin.x, release.origin.z) + release.height,
            release.origin.z,
          ),
          release.width,
          release.opacity,
          release,
          { rotation: release.rotation ?? 0, texture: release.texture },
        ),
      );
    const trace = cue.flightTrace;
    const beam = trace && shotFx(cue)?.shotDraw?.beam;
    const sample = beam && visibleProjectileTrace(trace!, now);
    if (beam && sample) {
      // A laser lingers along the path: a thin bright core inside a faint glow.
      const { length, opacity } = sample;
      const y = fxTraceHeight(trace!.from, groundAt, arrowHeight);
      const from = at(trace!.from.x, y, trace!.from.z);
      const to = at(from.x + trace!.dx * length, y, from.z + trace!.dz * length);
      draws.push(
        { kind: 'beam', from, to, width: 0.15, ink: { color: beam.glow, opacity: 0.32 * opacity } },
        { kind: 'beam', from, to, width: 0.045, ink: { color: beam.color, opacity } },
      );
    }
    const flash = shotFx(cue)?.chargeFlash;
    if (!flash || cue.releaseTick === undefined) continue;
    if (cue.cancelledAt !== undefined && cue.cancelledAt <= now) continue;
    const combatant = view.combatants[cue.slot];
    if (!combatant || combatant.respawn) continue;
    const sinceRelease = now - cue.releaseTick;
    if (sinceRelease >= 3) continue;
    // The light gathers before the caster while it charges and fades once the shot is away.
    const charging = sinceRelease < 0;
    const progress = (now - cue.tick) / (cue.releaseTick - cue.tick);
    const yaw = Math.atan2(cue.to.x - cue.from.x, cue.to.z - cue.from.z);
    const stand = scene.positions[cue.slot] ?? combatant;
    draws.push(
      ...lightSprite(
        at(
          stand.x + 0.65 * Math.sin(yaw),
          scene.height(cue.slot) + 1.25,
          stand.z + 0.65 * Math.cos(yaw),
        ),
        charging ? 0.4 + 0.28 * progress : 1.2,
        charging ? 0.28 + 0.42 * progress : 1 - sinceRelease / 3,
        halo(flash.color),
      ),
    );
  }

  for (const shot of [...view.projectiles, ...view.endedProjectiles]) {
    const kit = heroKit(shot.hero);
    const fx = heroFx(kit).skills?.[skillKeys[shot.skill]];
    // A blade wave is drawn from the frame on its own.
    if (fx?.bladeWave) continue;
    const form = fx?.projectile;
    const advance = projectileAdvance(shot, subtick);
    const x = shot.x + shot.dx * advance,
      z = shot.z + shot.dz * advance,
      yaw = Math.atan2(shot.dx, shot.dz);
    if (form === 'arrow') {
      const y = shot.height ?? arrowHeight;
      const tip = at(x, y, z);
      const ahead = at(shot.dx, 0, shot.dz);
      const colors = arrowColors(kit, shotElement(view.combatants, shot));
      if (!colors) {
        const size = shot.skill === 3 ? 1.6 : 1;
        draws.push(
          ...arrowDraws(tip, ahead, attackLight(kit, shot.skill), 1, {
            width: 2.2 * size,
            length: size,
          }),
        );
        continue;
      }
      // An ultimate's arrow takes its own colour and a wider, brighter wake.
      const ultimate = !!fx?.shotDraw?.color;
      const volley = fx?.arrowVolley;
      draws.push(
        ...arrowDraws(tip, ahead, ultimate ? colors.ultimate : colors.arrow, 1, {
          width: volley?.width ?? 1,
          length: volley?.length ?? 1,
        }),
      );
      if (!reducedMotion && shot.remaining > 0) {
        const trail = Math.min(
          volley?.wake.length ?? 0.7,
          shot.attack.flight.reach - shot.remaining + advance,
        );
        if (trail > 0 || ultimate)
          draws.push(
            ...lightSprite(
              at(x - shot.dx * trail, y, z - shot.dz * trail),
              volley?.wake.width ?? (ultimate ? 1.28 : 0.48),
              volley?.wake.opacity ?? (ultimate ? 0.9 : 0.65),
              halo(ultimate ? colors.ultimateWake : colors.trail),
            ),
          );
      }
      continue;
    }
    const style = fx?.orbFlight;
    const center = at(x, shot.height ?? style?.height ?? 1, z);
    if (style) {
      // A dark ball with a rim of colour: its centre glows through a shell bright at its outline.
      body(center, style.size, style.center, { yaw });
      body(center, style.size, style.rim, { yaw, surface: 'shell' });
      for (const sample of orbFlightLights(
        style,
        shot,
        { x, z },
        advance,
        now,
        reducedMotion,
        scene.camera,
      ))
        draws.push(
          ...lightSprite(at(sample.x, sample.y, sample.z), sample.width, sample.opacity, sample, {
            // A light with a grain lies along the flight in the picture.
            rotation: 'rotation' in sample ? sample.rotation : 0,
          }),
        );
    } else if (form === 'pellet' || form === 'slug') {
      const width = form === 'slug' ? 0.38 : 0.24;
      body(center, at(width, width, form === 'slug' ? 1.25 : 0.65), brass, { yaw });
    } else if (form === 'hand') {
      draws.push(...handDraws(center, yaw, shot.hero, shot.skill));
      // A thrown hand trails mist that curls as it falls behind.
      if (!reducedMotion)
        draws.push(
          ...handMistDraws(center, yaw, shot.attack.flight.reach - shot.remaining + advance, now),
        );
    } else body(center, at(0.32, 0.32, 0.7), attackLight(kit, shot.skill), { yaw });
  }
  return draws;
}
