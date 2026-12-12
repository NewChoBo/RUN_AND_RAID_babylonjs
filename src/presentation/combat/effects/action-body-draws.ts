import type { Draw, Ink } from '@run-and-raid/engine-core/contract/frame.ts';
import { lightBlend } from '@run-and-raid/engine-core/fx.ts';
import { heldFade } from '@run-and-raid/engine-core/runtime/envelope.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { combatParticle } from '#content/combat/asset-paths.ts';
import { defaultFieldLight } from '#content/combat/field-light.ts';
import { heroFx, skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { CombatPoint } from '#game/combat/combat-state.ts';
import { heroKit } from '#game/heroes/hero-id.ts';
import {
  areaEffectColors,
  attackColor,
  groundPulseCenter,
  groundPulseLight,
  isFullMoonSpin,
  isSelfBurst,
  sampleVortexField,
  visibleActionEffect,
  type ActionEffectFrame,
} from './action-effects.ts';
import { showsActionBody } from './action-body.ts';
import { ringBrushRoughness } from './area/area-impact-rim.ts';
import { firePillarFrame } from './area/fire-pillar.ts';
import type { CombatEffectScene } from './combat-effect-draws.ts';
import { fixedGroundPoint, flatFxGround } from './effect-space.ts';

const tau = Math.PI * 2;
/** How many shards a body throws, and how wide each is at its foot. */
const shardCount = 6;
const shardWidth = 0.13;
/** How thick the growing ring of a body without a footprint is, as a share of its radius. */
const ringBand = 0.037;

/**
 * The body of an action's effect where it lands, as a hero's art paints it: the hero's particle
 * sheet stamped on the ground under an area and flashing where the effect is, the light of a
 * field spread over its reach, a brushed ring that grows out to the reach of an area without a
 * footprint and rises with a heal, and shards that fly out of the effect, spin with a vortex or
 * fly ahead as an arrow. The footprint's rim and a sector's edge are `combatEffectDraws`'s.
 */
export function actionBodyDraws(scene: CombatEffectScene): Draw[] {
  const draws: Draw[] = [];
  const { view, subtick, reducedMotion } = scene;
  const groundAt = scene.groundAt ?? flatFxGround;
  const groundPointAfter = scene.groundPointAfter ?? fixedGroundPoint;
  const now = view.tick + subtick;
  const groundTick = scene.groundTick ?? now;
  for (const cue of view.actions) {
    if (!showsActionBody(view, cue)) continue;
    const effect = visibleActionEffect(view, cue, now);
    if (effect) draws.push(...bodyOf(effect));
  }
  return draws;

  function bodyOf(frame: ActionEffectFrame): Draw[] {
    const { cue, age, duration, delay } = frame;
    const { hero, skill, fx } = cue;
    const kit = heroKit(hero);
    const art = heroFx(kit);
    const combatant = view.combatants[cue.slot]!;
    const tickRate = combatant.tickRate;
    // A dash's own blades, and a lunge's cut, are drawn by the shared draws.
    if (cue.phase === 'dash' && (art.dashTrail || fx === 'swiftLunge')) return [];
    // A pulling field, a rain of arrows, a pillar of fire and a thrown hammer's burst are too.
    if (sampleVortexField(frame, tickRate, reducedMotion) || fx === 'arrowRain') return [];
    if (firePillarFrame(cue, now, tickRate, reducedMotion)) return [];
    const arrival = cue.motionImpact === 'pending' ? undefined : cue.motionImpact;
    if (fx === 'hammerThrow' && arrival) return [];
    const impact =
      arrival && groundPointAfter(arrival.point, Math.max(0, groundTick - arrival.tick), tickRate);
    const kind = cue.aimKind;
    const roadMotion = cue.phase === 'dash';
    const groundAge = Math.max(0, groundTick - cue.tick);
    const afterContact = Math.max(0, groundAge - delay);
    let from: CombatPoint = roadMotion ? groundPointAfter(cue.from, afterContact) : cue.from;
    let to: CombatPoint =
      roadMotion || kind === 'field' || kind === 'leap'
        ? groundPointAfter(cue.to, groundAge)
        : cue.to;
    if (impact) from = to = impact;
    // The Full Moon finisher is a sweep around the combatant as the road passes underneath.
    else if (isFullMoonSpin(cue)) from = to = scene.positions[cue.slot] ?? combatant;
    // A slam lands where its caster stood on the contact tick.
    else if (fx === 'hammerSlam') to = groundPointAfter(cue.impactOrigin ?? from, afterContact);
    else if (cue.footprint && kind === 'pulse' && !roadMotion) {
      // A burst around its caster lies on the road just ahead of where it was cast.
      to = groundPulseCenter(frame, groundTick, groundPointAfter, tickRate);
      from = isSelfBurst(cue) ? to : groundPointAfter(from, afterContact);
    }
    const t = age / duration;
    const strength = skill === 3 ? 1.75 : skill === 'basic' ? 0.65 : 1;
    const radius = cue.footprint?.radius ?? strength;
    const groundPulse = groundPulseLight(frame, reducedMotion, tickRate);
    // Every pulse layer stands on the same shared road anchor.
    if (groundPulse) to = groundPulseCenter(frame, groundTick, groundPointAfter, tickRate);
    const floor = groundAt(to.x, to.z);
    const fieldStyle = cue.attackKind === 'field' ? skillFx(cue.skillId)?.fieldLight : undefined;
    const color =
      groundPulse?.impactColor ??
      fieldStyle?.rimColor ??
      fieldStyle?.color ??
      attackColor(kit, cue.visual);
    const sheet = art.sprite;
    // The artist's sheet keeps its light in its brightness. A hero's own cast colour adds.
    const sigil: Ink = {
      color,
      opacity: 1,
      pattern: 'halo',
      ...(sheet && { texture: combatParticle(sheet) }),
      ...(art.castColors?.[cue.visual] && { blend: 'add' as const }),
    };
    const area = kind === 'field' || kind === 'leap' || kind === 'pulse';
    const healing = kind === 'ward';
    const direct = skill === 'basic' || cue.attackKind === 'direct';
    const impactTime =
      impact || delay || area || healing || direct || art.particles === 'heavy' ? 0 : 0.48;
    const burst = Math.max(0, (t - impactTime) / (1 - impactTime));
    const halfAngle = cue.footprint?.halfAngle;
    const ringSize = radius * Math.min(1, 0.18 + burst * 4);
    const fade = heldFade(t, 1, 0.75);
    const angle = tau * t;
    const out: Draw[] = [];

    // Feathered light inside a field's footprint, anchored to the same patch of road.
    if (
      !groundPulse &&
      !reducedMotion &&
      cue.attackKind === 'field' &&
      (fieldStyle || cue.visual === 'fire' || cue.visual === 'poison' || cue.visual === 'magic')
    ) {
      const haze = cue.visual !== 'magic';
      const swell = cue.fieldPulse ? (1 + Math.cos((tau * age) / cue.fieldPulse)) / 2 : 1 - t;
      const pattern = fieldStyle?.pattern ?? (haze ? 'haze' : 'halo');
      const [faint, bright] = defaultFieldLight.opacity;
      const [narrow, wide] = defaultFieldLight.widthInRadii;
      const opacity = (fieldStyle?.opacity ?? faint + (bright - faint) * swell) * fade;
      if (opacity > 0)
        out.push({
          kind: 'disc',
          center: { x: to.x, y: floor + 0.065, z: to.z },
          radius: (radius * (fieldStyle?.widthInRadii ?? narrow + (wide - narrow) * swell)) / 2,
          ink: {
            color: areaEffectColors(hero, cue.skillId, cue.visual, true).body,
            opacity: Math.min(1, opacity),
            pattern,
            ...(fieldStyle?.roughness !== undefined && { roughness: fieldStyle.roughness }),
            blend: lightBlend(pattern),
          },
          // A void turns steadily, like something being drawn in. Smoke only sways.
          yaw: pattern === 'void' ? age * 0.05 : haze ? 0.28 * Math.sin(age * 0.12 + cue.slot) : 0,
        });
    }

    // A ring that grows to the reach of an area or an ultimate without a footprint, rising with a
    // heal. A footprint's rim is a range line of its own.
    if (
      halfAngle === undefined &&
      !cue.footprint?.radius &&
      !groundPulse &&
      (area || healing || skill === 3)
    ) {
      const boundary = ringSize * fade;
      if (boundary > 0)
        out.push({
          kind: 'ring',
          center: {
            x: to.x,
            y: floor + (healing ? 0.25 + t * 1.6 : 0.1 + 0.04 * Math.sin(angle)),
            z: to.z,
          },
          radius: boundary,
          thickness: ringBand * boundary,
          ink: { color, opacity: 1, roughness: ringBrushRoughness },
        });
    }

    // A swing whose weapon leaves its own trail shows only that.
    if ((fx === 'weaponSweep' || isFullMoonSpin(cue)) && scene.hasBladeTrail?.(cue.slot))
      return out;

    const stamped = halfAngle === undefined && (area || skill === 3);
    const flashing = !groundPulse?.rings;
    // The sheet stamped on the ground under an area, turning with a vortex.
    if (stamped && flashing && ringSize * fade > 0)
      out.push({
        kind: 'disc',
        center: { x: to.x, y: floor + 0.08, z: to.z },
        radius: ringSize * fade,
        ink: sigil,
        yaw: art.particles === 'vortex' ? angle : cue.slot * 0.7,
      });

    const travel = impactTime ? Math.min(1, t / impactTime) : 1;
    const x = from.x + (to.x - from.x) * travel;
    const z = from.z + (to.z - from.z) * travel;
    const startY = groundAt(cue.from.x, cue.from.z) + cue.fromY;
    const endY = groundAt(cue.to.x, cue.to.z) + cue.toY;
    const y = arrival ? floor + 0.9 + arrival.height : startY + (endY - startY) * travel;
    // The sheet flashing where the effect is, swelling and shrinking over its life.
    const flash = (0.5 + Math.sin(Math.PI * t) * 1.8) * strength * fade;
    if (flashing && flash > 0)
      out.push({
        kind: 'sprite',
        center: { x, y: area ? floor + 0.4 : y, z },
        width: flash,
        height: flash,
        rotation: 0,
        ink: sigil,
      });
    // A burst on the ground throws its own streaks and sparks.
    if (groundPulse) return out;

    const shard = (
      center: Vec3,
      size: Vec3,
      turn: { yaw: number; pitch?: number; roll?: number },
    ) =>
      out.push({
        kind: 'shape',
        shape: 'cone',
        center,
        size,
        ...turn,
        surface: 'flat',
        ink: { color, opacity: 1 },
      });
    // An arrow flies ahead as a single point toward where it lands.
    if (art.particles === 'arrows' && !area && travel < 1) {
      shard(
        { x, y, z },
        { x: 1.2 * shardWidth, y: 1.48 * strength, z: 1.2 * shardWidth },
        { yaw: Math.atan2(to.x - from.x, to.z - from.z), pitch: Math.PI / 2 },
      );
      return out;
    }
    const spiral = art.particles === 'vortex' || art.particles === 'spiral';
    const spread = (area ? ringSize * 0.78 : 0.65 * strength) * (0.25 + t * 0.75);
    const length = (area ? 0.72 : 0.39) * strength * fade;
    const width = shardWidth * strength * fade;
    if (length <= 0) return out;
    for (let index = 0; index < shardCount; index++) {
      const phase = (age / 15 + index * 0.19) % 1;
      const sweep =
        halfAngle === undefined
          ? (tau * index) / shardCount + cue.slot + (spiral ? angle : 0)
          : Math.PI / 2 - (cue.facing ?? 0) + halfAngle * ((2 * index) / (shardCount - 1) - 1);
      shard(
        {
          x: x + Math.cos(sweep) * spread,
          y: (area ? floor + 0.13 : y) + (spiral ? phase : Math.sin(Math.PI * t)) * strength,
          z: z + Math.sin(sweep) * spread,
        },
        { x: width, y: length, z: width },
        { yaw: -sweep, roll: art.particles === 'heavy' ? -1.2 : -0.48 },
      );
    }
    return out;
  }
}
