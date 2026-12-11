import type { Draw, Ink } from '@run-and-raid/engine-core/contract/frame.ts';
import { lightBlend, type LightPattern } from '@run-and-raid/engine-core/fx.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { heroFx, skillFx } from '#content/combat/hero-fx/catalog.ts';
import { skillKeys } from '#game/combat/skills/skill-rule.ts';
import type { CombatPoint } from '#game/combat/combat-state.ts';
import {
  attackColor,
  groundPulseCenter,
  groundPulseLight,
  sampleVortexField,
  visibleActionEffect,
} from './action-effects.ts';
import { groundPulseDraws } from './area/ground-pulse-draws.ts';
import { rangeLineMetres, ringBrushRoughness } from './area/area-impact-rim.ts';
import { sampleAreaFlames } from './area/area-flames.ts';
import { firePillarFrame, firePillarRibbonPath } from './area/fire-pillar.ts';
import { flameSprites } from './flame-sprites.ts';
import { sampleFieldPulseWaves } from './area/field-pulse.ts';
import { sampleArrowRain } from './motion/arrow-rain-pattern.ts';
import { arrowDraws } from './arrow-draws.ts';
import { dashWindDraws } from './motion/dash-wind.ts';
import { shadowBladeDraws } from './motion/shadow-blades.ts';
import { quarryMarkDraws } from './status/quarry-mark.ts';
import { healingDraws } from './status/healing.ts';
import { statusMarkDraws } from './status/status-marks.ts';
import { hitDraws } from './hit-draws.ts';
import { flyingShotDraws } from './motion/flying-shot-draws.ts';
import { airArrowDraws } from './motion/air-arrow-draws.ts';
import { trackingDaggerDraws } from './motion/tracking-dagger-draws.ts';
import { graspDraws } from './motion/hand-draws.ts';
import { iceDraws } from './status/ice-draws.ts';
import { thrownWeaponDraws } from './motion/thrown-weapon-draws.ts';
import { burnDraws } from './status/burn-draws.ts';
import { chargeWindDraws, sampleChargeWind } from './status/charge-wind.ts';
import { fadeOut, heldFade } from '@run-and-raid/engine-core/runtime/envelope.ts';
import { longshotEffectColors } from '#content/combat/effect-colors.ts';
import { showsActionBody } from './action-body.ts';
import { heroKit } from '#game/heroes/hero-id.ts';
import { swordCutDraws, swordCutHeight, swordCutTicks } from './motion/sword-cut.ts';
import { actionLocked } from '#game/combat/crowd-control.ts';
import { linkEndpointLight, sampleHammerImpact } from './burst-light.ts';
import { hammerImpactDraws } from './hammer-impact-draws.ts';
import { combatEffectDraws, type CombatEffectScene } from './combat-effect-draws.ts';
import { actionBodyDraws } from './action-body-draws.ts';
import { fixedGroundPoint, flatFxGround } from './effect-space.ts';
import { visiblePlacedTrapLights } from './area/placed-trap-light.ts';
import { sampleDecoyImpact } from './status/decoy.ts';

interface LightInk {
  readonly color: string;
  readonly pattern: LightPattern;
  readonly roughness?: number | undefined;
}

/** Light of a pattern. Every pattern adds to the scene except smoke and darkness, which lie over it. */
const lightInk = ({ color, pattern, roughness }: LightInk, opacity: number): Ink => ({
  color,
  opacity: Math.min(1, opacity),
  pattern,
  ...(roughness !== undefined && { roughness }),
  blend: lightBlend(pattern),
});

/** How wide the ring that holds a rain of arrows is, as a share of its radius. */
const rainRingBand = 0.037;
/** The colour of the lines a skill links its targets with. */
const linkColor = '#8ce6ff';
/** How high a link runs above the ground, and how it sags and rises between its ends. */
const linkHeight = 1.45;
/** How high a health bar stands over its combatant's feet when the stage does not say. */
const defaultBarHeight = 2.2;
/** The reach of a thrown hammer's burst when its cast records none: that of an ultimate. */
const hammerThrowRadius = 1.75;

/**
 * Combat effects every driver draws the same. The rims, streaks and balls of
 * `combatEffectDraws` and the body of each action where it lands (`actionBodyDraws`) come first.
 * Armed traps light the ground where they wait; a decoy's burst flashes; a ward orb
 * floats over the hero who holds it; a skill that links its targets draws the links and lights
 * their ends; a pulling field turns on the ground with its orb, rims and the wisps it draws in;
 * a splash burns inside its circle; a pillar of fire warns, erupts in flames, ribbons and debris
 * and fades; a rain of arrows falls over its circle, with a ring for each wave of hits.
 */
export function combatSharedDraws(scene: CombatEffectScene): Draw[] {
  const draws: Draw[] = [];
  const { view, subtick, positions, reducedMotion } = scene;
  const groundAt = scene.groundAt ?? flatFxGround;
  const groundPointAfter = scene.groundPointAfter ?? fixedGroundPoint;
  const now = view.tick + subtick;
  const groundTick = scene.groundTick ?? now;
  const viewerTeam = scene.viewerTeam ?? 0;

  function sprite(center: Vec3, width: number, opacity: number, ink: LightInk, rotation = 0) {
    if (opacity <= 0 || width <= 0) return;
    draws.push({
      kind: 'sprite',
      center,
      width,
      height: width,
      rotation,
      ink: lightInk(ink, opacity),
    });
  }

  /** The line that marks where a range ends, `width` wide inside `radius`. */
  function rim(center: Vec3, radius: number, width: number, color: string, opacity: number) {
    if (radius <= 0 || opacity <= 0) return;
    draws.push({
      kind: 'ring',
      center,
      radius: radius - width / 2,
      thickness: width,
      ink: { color, opacity },
    });
  }

  // Areas show their rims, spins their streaks and plain homing shots a ball.
  draws.push(...combatEffectDraws(scene));

  // Where an action lands its body shows: the hero's particle sheet, a field's light, a growing
  // ring and shards.
  draws.push(...actionBodyDraws(scene));

  // A rush trails wind off both shoulders.
  draws.push(...dashWindDraws(view, subtick, scene.dashPosition, scene.shoulders));

  // A charging skill gathers light and wind round its caster and blows the wind out on release.
  const standing = (combatant: { slot: number; x: number; z: number }) =>
    positions[combatant.slot] ?? combatant;
  for (const cue of view.actions)
    draws.push(
      ...chargeWindDraws(sampleChargeWind(view, cue, subtick, reducedMotion, standing, groundAt)),
    );

  // A hunter marks its quarry over its head.
  const barHeight = (slot: number) => scene.barHeight?.(slot) ?? defaultBarHeight;
  draws.push(
    ...quarryMarkDraws(view, positions, subtick, scene.height, barHeight, scene.objectiveMark),
  );

  // Healing flies, seals and lands.
  draws.push(...healingDraws(scene));

  // Statuses mark their combatants: mist, auras, a glow underfoot, glyphs and names overhead.
  draws.push(...statusMarkDraws(scene));

  // What burns flickers with flame.
  draws.push(...burnDraws(scene));

  // Hits burst where they land.
  draws.push(...hitDraws(scene));

  // Shots fly with their lights and wakes; a laser lingers along its path.
  draws.push(...flyingShotDraws(scene));

  // Arrows shot into the air fall on the road, splash and stay planted.
  draws.push(...airArrowDraws(scene));

  // A thrown dagger flies point first at the target it follows.
  draws.push(...trackingDaggerDraws(scene));

  // A hand holds what it caught on its way back; a rush by a skill that throws hands trails mist.
  draws.push(...graspDraws(scene));

  // Ice orbits the hero who keeps it, circles it as swords while it counters and flies as lances.
  draws.push(...iceDraws(scene));

  // A thrown weapon tumbles at its target after light gathers round its hero.
  draws.push(...thrownWeaponDraws(scene));

  // A trap its own side has set lights the ground it covers.
  for (const { point, diameter, style } of visiblePlacedTrapLights(
    view.combatants,
    viewerTeam,
    groundTick,
    groundPointAfter,
  ))
    draws.push({
      kind: 'disc',
      center: { x: point.x, y: groundAt(point.x, point.z) + 0.065, z: point.z },
      radius: diameter / 2,
      ink: lightInk(style, style.opacity),
    });

  // A decoy's burst flashes at its middle, and a splash that burns does so inside its circle.
  // Their rims are accents.
  for (const impact of view.areaImpacts ?? []) {
    const combatant = view.combatants[impact.slot];
    if (!combatant) continue;
    const seconds = (now - impact.tick) / combatant.tickRate;
    const at = () =>
      groundPointAfter(impact, Math.max(0, groundTick - impact.tick), combatant.tickRate);
    const decoy = sampleDecoyImpact(combatant, impact, seconds);
    if (decoy) {
      if (decoy.flash.opacity <= 0 || reducedMotion) continue;
      const point = at();
      sprite(
        { x: point.x, y: groundAt(point.x, point.z) + 0.94, z: point.z },
        decoy.flash.width,
        decoy.flash.opacity,
        { color: decoy.flash.color, pattern: 'glint' },
      );
      continue;
    }
    const areaFlames = skillFx(`${combatant.hero}:${skillKeys[impact.skill]}`)?.areaFlames;
    if (!areaFlames || seconds < 0 || seconds >= areaFlames.seconds) continue;
    const point = at();
    for (const flame of sampleAreaFlames(areaFlames, impact.radius, seconds, reducedMotion).flames)
      draws.push(
        ...flameSprites(
          {
            x: point.x + flame.x,
            y: groundAt(point.x + flame.x, point.z + flame.z) + flame.height / 2,
            z: point.z + flame.z,
          },
          flame.width,
          flame.height,
          flame.opacity,
        ),
      );
  }

  // The orb of a hero who wards floats over that hero, or over the ally it warded last.
  const warder = view.combatants.find((r) => heroFx(r.hero)?.wardOrb && !r.respawn);
  const orb = warder && heroFx(warder.hero)?.wardOrb;
  if (warder && orb) {
    const carrier = view.combatants[warder.lastWard ?? warder.slot]!;
    const point = positions[carrier.slot] ?? carrier;
    const center = { x: point.x, y: orb.height + scene.height(carrier.slot), z: point.z };
    const size = (scale: number) => ({ x: scale, y: scale, z: scale });
    // A solid ball, so it stands in front of the bar it floats by, glowing white-hot with its light.
    draws.push(
      {
        kind: 'shape',
        shape: 'sphere',
        center,
        size: size(orb.diameter),
        yaw: 0,
        ink: { color: orb.color, opacity: 1 },
      },
      {
        kind: 'shape',
        shape: 'sphere',
        center,
        size: size(orb.diameter * 1.02),
        yaw: 0,
        surface: 'flat',
        ink: { color: orb.color, opacity: 0.85, blend: 'add' },
      },
    );
  }

  for (const cue of view.actions) {
    if (!showsActionBody(view, cue)) continue;
    const effect = visibleActionEffect(view, cue, now);
    if (!effect) continue;
    const combatant = view.combatants[cue.slot]!;
    const tickRate = combatant.tickRate;
    // A dash that cuts blades of its own cuts them round its hero, in place of any other effect.
    const blades = cue.phase === 'dash' ? heroFx(heroKit(cue.hero))?.dashTrail : undefined;
    if (blades) {
      if (!combatant.respawn && !actionLocked(combatant)) {
        const point = positions[cue.slot] ?? combatant;
        draws.push(
          ...shadowBladeDraws(
            blades,
            { x: point.x, y: scene.height(cue.slot), z: point.z },
            Math.atan2(cue.to.x - cue.from.x, cue.to.z - cue.from.z),
            effect.age,
          ),
        );
      }
      continue;
    }
    // A swing whose weapon leaves no trail of its own cuts the air with a blade of light, where it
    // lands when it carries the swinger.
    const lunge = cue.fx === 'swiftLunge' && cue.phase === 'dash';
    if (
      (cue.fx === 'weaponSweep' || lunge) &&
      !(cue.phase === 'dash' && heroFx(heroKit(cue.hero))?.dashTrail) &&
      !scene.hasBladeTrail?.(cue.slot) &&
      !combatant.respawn &&
      !actionLocked(combatant)
    ) {
      const arrival = cue.motionImpact === 'pending' ? undefined : cue.motionImpact;
      const point = arrival
        ? groundPointAfter(arrival.point, Math.max(0, groundTick - arrival.tick), tickRate)
        : (positions[cue.slot] ?? combatant);
      const feet = arrival ? groundAt(point.x, point.z) + arrival.height : scene.height(cue.slot);
      draws.push(
        ...swordCutDraws(
          { x: point.x, y: feet + swordCutHeight, z: point.z },
          cue.facing ?? Math.atan2(cue.to.x - cue.from.x, cue.to.z - cue.from.z),
          (cue.comboStep ?? 0) % 2 ? -1 : 1,
          effect.age / swordCutTicks,
        ),
      );
    }
    // A thrown hammer bursts where it lands.
    const arrival = cue.motionImpact === 'pending' ? undefined : cue.motionImpact;
    if (cue.fx === 'hammerThrow' && arrival) {
      const impact = sampleHammerImpact(
        effect.age,
        tickRate,
        cue.footprint?.radius ?? hammerThrowRadius,
        reducedMotion,
      );
      if (!impact) continue;
      const point = groundPointAfter(
        arrival.point,
        Math.max(0, groundTick - arrival.tick),
        tickRate,
      );
      const floor = groundAt(point.x, point.z);
      draws.push(
        ...hammerImpactDraws({ x: point.x, y: floor + arrival.height, z: point.z }, floor, impact),
      );
      continue;
    }
    if (cue.fx === 'arrowRain') {
      // A rain of arrows: each arrow falls with a light behind it and flashes where it lands. On
      // flat ground a faint ring holds the circle and a brushed ring runs out with each wave of
      // hits; on terrain the accents lay both over the ground.
      const center = groundPulseCenter(effect, groundTick, groundPointAfter, tickRate);
      const radius = cue.footprint?.radius ?? 1;
      if (!scene.groundAt) {
        const t = effect.age / effect.duration;
        draws.push({
          kind: 'ring',
          center: { x: center.x, y: 0.07, z: center.z },
          radius: radius * (1 - rainRingBand / 2),
          thickness: radius * rainRingBand,
          ink: { color: longshotEffectColors.arrow, opacity: 0.3 * heldFade(t, 1, 0.75) },
        });
        const [wave] = sampleFieldPulseWaves(cue, now, tickRate, reducedMotion);
        if (wave && wave.opacity > 0)
          draws.push({
            kind: 'ring',
            center: { x: center.x, y: 0.09, z: center.z },
            radius: wave.radius * (1 - wave.thickness / 2),
            thickness: wave.radius * wave.thickness,
            ink: { color: wave.color, opacity: wave.opacity, roughness: ringBrushRoughness },
          });
      }
      const wake = { color: longshotEffectColors.trail, pattern: 'halo' } as const;
      for (const drop of sampleArrowRain(
        radius,
        effect.age,
        cue.fieldTicks ?? effect.duration,
        cue.id,
        reducedMotion,
        tickRate,
      )) {
        const floor = groundAt(center.x + drop.end.x, center.z + drop.end.z);
        const from = {
          x: center.x + drop.from.x,
          y: floor + drop.from.y,
          z: center.z + drop.from.z,
        };
        const end = { x: center.x + drop.end.x, y: floor + drop.end.y, z: center.z + drop.end.z };
        const between = (share: number): Vec3 => ({
          x: from.x + (end.x - from.x) * share,
          y: from.y + (end.y - from.y) * share,
          z: from.z + (end.z - from.z) * share,
        });
        const planted = drop.age - drop.flight;
        draws.push(
          ...arrowDraws(
            between(drop.progress),
            { x: end.x - from.x, y: end.y - from.y, z: end.z - from.z },
            longshotEffectColors.arrow,
            planted < 0 ? 1 : fadeOut(planted / drop.linger),
          ),
        );
        if (reducedMotion) continue;
        if (planted < 0) {
          if (drop.progress >= 0.16) sprite(between(drop.progress - 0.16), 0.47, 0.65, wake);
        } else if (planted < 5)
          sprite(
            { x: end.x, y: floor + 0.22, z: end.z },
            0.85 + planted * 0.13,
            0.8 * (1 - planted / 5),
            wake,
          );
      }
      continue;
    }
    // A pillar of fire: its warning rim and ground light, then the tongues, their cores and the
    // wall of fire on its rim, ribbons winding up round it and stones thrown out.
    const pillar = firePillarFrame(cue, now, tickRate, reducedMotion);
    if (pillar) {
      const { x, z } = groundPulseCenter(effect, groundTick, groundPointAfter, tickRate);
      const floor = groundAt(x, z);
      const { style } = pillar;
      rim(
        { x, y: floor + 0.09, z },
        pillar.radius,
        rangeLineMetres,
        style.warning.color,
        pillar.rimOpacity,
      );
      if (pillar.glowOpacity > 0)
        draws.push({
          kind: 'disc',
          center: { x, y: floor + 0.07, z },
          radius: pillar.radius,
          ink: lightInk(style.glow, pillar.glowOpacity),
        });
      for (const flame of [...pillar.flames, ...pillar.curtain])
        draws.push(
          ...flameSprites(
            { x: x + flame.x, y: floor + flame.height / 2, z: z + flame.z },
            flame.width,
            flame.height,
            flame.opacity,
          ),
        );
      for (const flame of pillar.flames)
        if (flame.coreOpacity > 0)
          draws.push({
            kind: 'sprite',
            center: { x: x + flame.x, y: floor + flame.height / 2, z: z + flame.z },
            width: style.core.width,
            height: flame.height,
            rotation: 0,
            ink: lightInk(style.core, flame.coreOpacity),
          });
      const path = firePillarRibbonPath(
        style.ribbon.turns,
        style.ribbon.width / style.ribbon.height,
      );
      for (const [index, ribbon] of pillar.ribbons.entries()) {
        if (ribbon.opacity <= 0) continue;
        const [cos, sin] = [Math.cos(ribbon.yaw), Math.sin(ribbon.yaw)];
        draws.push({
          kind: 'polyline',
          points: path.map((point) => ({
            x: x + (point.x * cos + point.z * sin) * ribbon.radius,
            y: floor + ribbon.y + point.y * ribbon.height,
            z: z + (point.z * cos - point.x * sin) * ribbon.radius,
          })),
          offsets: path.map((point) => ({ x: 0, y: (point.width / 2) * ribbon.height, z: 0 })),
          closed: false,
          width: 0,
          // The ribbon fades toward both edges in the original: about half its light on average.
          ink: {
            color: style.ribbon.colors[index]!,
            opacity: 0.6 * ribbon.opacity,
            blend: 'add',
          },
        });
      }
      for (const piece of pillar.debris)
        if (piece.opacity > 0)
          draws.push({
            kind: 'shape',
            shape: 'octahedron',
            center: { x: x + piece.x, y: floor + piece.y, z: z + piece.z },
            size: { x: piece.size, y: piece.size, z: piece.size },
            yaw: piece.yaw,
            pitch: piece.roll,
            ink: { color: style.debris.color, opacity: piece.opacity },
          });
      continue;
    }
    // A pulling field: darkness or mist turning over the reach of the pull, its rim, the circle
    // that hurts and an orb at its heart, and wisps drawn in from the edge.
    const vortex = sampleVortexField(effect, tickRate, reducedMotion);
    if (vortex) {
      const { style, outer, inner, fade, turn } = vortex;
      const center = groundPulseCenter(effect, groundTick, groundPointAfter, tickRate);
      const floor = groundAt(center.x, center.z);
      const pattern = style.fieldPattern ?? 'mist';
      draws.push({
        kind: 'disc',
        center: { x: center.x, y: floor + 0.06, z: center.z },
        radius: outer,
        ink: lightInk(
          { color: style.field, pattern, roughness: 0.35 },
          (style.fieldOpacity ?? 0.55) * fade,
        ),
        // A void turns as it pulls: its arms trail, so they read as being drawn in.
        ...(pattern === 'void' && { yaw: turn }),
      });
      rim({ ...center, y: floor + 0.07 }, outer, rangeLineMetres, style.outerBoundary, 0.34 * fade);
      // The circle that hurts is the one to see: a little wider than the reach of the pull.
      rim(
        { ...center, y: floor + 0.1 },
        inner,
        1.5 * rangeLineMetres,
        style.innerBoundary,
        0.82 * fade,
      );
      // The orb is a solid ball of its core colour, which hides what is behind it, with its rim
      // colour glowing at its outline.
      const orbRadius = inner * 0.48;
      const orbCenter = { x: center.x, y: floor + orbRadius, z: center.z };
      const ball = (scale: number) => ({ x: scale, y: scale, z: scale });
      draws.push(
        {
          kind: 'shape',
          shape: 'sphere',
          center: orbCenter,
          size: ball(2 * orbRadius * 0.96),
          yaw: 0,
          ink: { color: style.core, opacity: fade },
        },
        {
          kind: 'shape',
          shape: 'sphere',
          center: orbCenter,
          size: ball(2 * orbRadius),
          yaw: 0,
          surface: 'shell',
          ink: { color: style.rim, opacity: 0.4 * fade },
        },
      );
      const wispInk = { color: style.wisp, pattern: 'mist', roughness: 0.35 } as const;
      for (const wisp of vortex.wisps)
        sprite(
          { x: center.x + wisp.x, y: floor + wisp.y, z: center.z + wisp.z },
          wisp.width,
          wisp.opacity,
          wispInk,
        );
      continue;
    }
    // A burst on the ground: its light, shockwave, flash, streaks and sparks.
    const pulse = groundPulseLight(effect, reducedMotion, tickRate);
    if (pulse) {
      const { x, z } = groundPulseCenter(effect, groundTick, groundPointAfter, tickRate);
      const fade = heldFade(effect.age / effect.duration, 1, 0.75);
      draws.push(
        ...groundPulseDraws(pulse, x, groundAt(x, z), z, {
          radius: cue.footprint?.radius ?? 0,
          rimColor: pulse.impactColor ?? attackColor(heroKit(cue.hero), cue.visual),
          rimOpacity:
            ((cue.attackKind === 'field' && skillFx(cue.skillId)?.fieldLight?.rimOpacity) || 0.65) *
            fade,
        }),
      );
    }
    // A skill that links its targets draws a bent line along each link and lights the ends.
    if (!cue.lines?.length || skillFx(cue.skillId)?.pillarLanes) continue;
    const ends: CombatPoint[] = [];
    for (const { from, to } of cue.lines) {
      if (!ends.some(({ x, z }) => x === to.x && z === to.z)) ends.push(to);
      const dx = to.x - from.x,
        dz = to.z - from.z;
      const start = groundAt(from.x, from.z);
      const end = groundAt(to.x, to.z);
      draws.push({
        kind: 'polyline',
        points: [
          { x: from.x, y: start + linkHeight, z: from.z },
          {
            x: from.x + dx * 0.34 + dz * 0.03,
            y: start + (end - start) * 0.34 + 1.68,
            z: from.z + dz * 0.34 - dx * 0.03,
          },
          {
            x: from.x + dx * 0.66 - dz * 0.03,
            y: start + (end - start) * 0.66 + 1.33,
            z: from.z + dz * 0.66 + dx * 0.03,
          },
          { x: to.x, y: end + linkHeight, z: to.z },
        ],
        closed: false,
        width: 0,
        ink: { color: linkColor, opacity: 1 },
      });
    }
    const light = linkEndpointLight(cue, effect.age, reducedMotion);
    if (light)
      for (const { x, z } of ends)
        sprite({ x, y: groundAt(x, z) + linkHeight, z }, light.width, light.opacity, light);
  }
  return draws;
}
