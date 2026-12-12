import { arenaTexture } from '#content/terrain/texture-url.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import type { ArenaMatch } from '#game/arena/arena-match.ts';
import type { FieldFrameInput, FieldLook } from '../actors/field-look.ts';
import { heroModelSpec, type HeroModelSource } from '../actors/hero-model.ts';
import { createFieldPlayerPresentation } from '../actors/field-player-presentation.ts';
import { LayeredPoseResolver } from '../actors/layered-pose.ts';
import { battleLightingSpec } from '../rendering/battle-lighting-levels.ts';
import { DAYLIGHT_PROBE, FIELD_LIGHTING } from '#content/terrain/field-lighting.ts';
import { terrainStatics } from '../terrain/terrain-statics.ts';
import type { CombatAim } from '#game/combat/combat-state.ts';
import { aimGuideDraws } from './aim/aim-guide.ts';
import { summonModelSpecs, summonPreviewFrame } from './aim/summon-preview.ts';
import { aimedCombatant, aimTargetMarkDraws } from './aim/target-mark.ts';
import { combatEffectDraws } from './effects/combat-effect-draws.ts';
import { combatAccentDraws } from './effects/combat-accent-draws.ts';
import { hitDraws } from './effects/hit-draws.ts';
import { flyingShotDraws } from './effects/motion/flying-shot-draws.ts';
import { airArrowDraws } from './effects/motion/air-arrow-draws.ts';
import { trackingDaggerDraws } from './effects/motion/tracking-dagger-draws.ts';
import { graspDraws } from './effects/motion/hand-draws.ts';
import { iceDraws } from './effects/status/ice-draws.ts';
import { thrownWeaponDraws } from './effects/motion/thrown-weapon-draws.ts';
import { damageTrail, healthBarLook, healthMeter } from './hud/health-display.ts';
import { heroFx } from '#content/combat/hero-fx/catalog.ts';
import type { AssetReport } from '@run-and-raid/engine-core/contract/report.ts';
import { clipTable } from '@run-and-raid/engine-core/runtime/clips.ts';
import type { StageSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import type { Draw, Frame, NodeFrame } from '@run-and-raid/engine-core/contract/frame.ts';

export const arenaLens = { fov: 0.9, near: 0.15, far: 100 };
export function arenaStageSpec(
  game: ArenaMatch,
  modelSource: (hero: HeroId) => HeroModelSource,
): StageSpec {
  const { shadow } = FIELD_LIGHTING;
  const counts = new Map<HeroId, number>();
  for (const { hero } of game.players) counts.set(hero, (counts.get(hero) ?? 0) + 1);
  return {
    lens: arenaLens,
    environment: {
      background: '#bacad6',
      lighting: battleLightingSpec(FIELD_LIGHTING),
      probe: DAYLIGHT_PROBE,
      shadow: {
        ...shadow,
        min: { x: -game.map.sizeX / 2 - 1, y: 0, z: -game.map.sizeZ / 2 - 1 },
        max: { x: game.map.sizeX / 2 + 1, y: 6, z: game.map.sizeZ / 2 + 1 },
      },
    },
    models: [
      ...[...counts].map(([hero, instances]) =>
        heroModelSpec(hero, hero, modelSource(hero), { instances }),
      ),
      ...summonModelSpecs(game.players),
    ],
    statics: [
      {
        kind: 'ground',
        id: 'court',
        size: game.map.sizeX + 2,
        length: game.map.sizeZ + 2,
        y: 0,
        subdivisions: 1,
        color: '#b4a998',
        texture: {
          url: arenaTexture('cobblestone_floor_001_diff_1k.webp'),
          asset: 'courtyard-stone',
          repeat: 8,
        },
        receiveShadows: true,
      },
      ...terrainStatics(game.map),
    ],
  };
}
export function createArenaScene(
  game: ArenaMatch,
  slot: number,
  report: AssetReport,
  defaultLook: (yaw: number) => FieldLook,
) {
  const local = game.players[slot]!;
  const actors = game.players.map((player, i) => {
    const clips = clipTable(report.models[player.hero]?.clips);
    return {
      present: createFieldPlayerPresentation(player.hero, i, clips, (s, t) =>
        game.match.actionTargetPoint(s, t),
      ),
      pose: new LayeredPoseResolver(clips, 0.1),
      position: { ...player.position, y: player.height },
    };
  });
  return (input: FieldFrameInput, reducedMotion: boolean, aim?: CombatAim | null): Frame => {
    const { dt, seconds } = input;
    const look = input.look ?? defaultLook(local.facing);
    const view = game.match;
    const nodes: NodeFrame[] = [];
    const draws: Draw[] = [];
    for (const p of game.players) {
      const i = p.playerSlot,
        actor = actors[i]!;
      const target = { ...p.position, y: p.height },
        old = actor.position;
      const snap = dt === 0 || Math.hypot(old.x - target.x, old.z - target.z) > 3;
      const blend = snap ? 1 : 1 - Math.exp(-dt * 24);
      const position = {
        x: old.x + (target.x - old.x) * blend,
        y: old.y + (target.y - old.y) * blend,
        z: old.z + (target.z - old.z) * blend,
      };
      const delta = { x: position.x - old.x, z: position.z - old.z };
      actor.position = position;
      const yaw = p.facing;
      const motion = actor.present({
        view,
        seconds,
        subtick: 0,
        position,
        delta,
        action: p.action,
        aimYaw: yaw,
        turnDt: snap ? 0 : dt,
      });
      const visible = !p.combatant.respawn && !(i === slot && look.hideLocalBody);
      nodes.push({
        id: i,
        model: p.hero,
        position,
        yaw: motion.yaw ?? yaw,
        visible,
        pose: motion.playback && actor.pose.resolve(motion.playback, dt)?.layers,
      });
      if (visible) {
        const box = report.models[p.hero]?.box;
        const vitals = healthMeter(p.combatant, view.tick);
        const { hp, max } = vitals;
        const trail = damageTrail(view.healthChanges, i, hp, max, view.tick, p.combatant.tickRate);
        draws.push({
          kind: 'bar',
          anchor: { ...position, y: position.y + (box?.head ?? 1.8) + 0.25 },
          width: 1.25,
          thickness: 0.09,
          ...healthBarLook(vitals, p.combatant.team === local.combatant.team, trail),
        });
      }
    }
    const focus = actors[slot]!.position;
    const camera = look.camera(
      focus,
      report.models[local.hero]?.box.head ?? 1.8,
      focus.y,
      game.terrain.rayBlocked,
      dt,
    );
    const effects = {
      view,
      positions: actors.map((a) => a.position),
      camera,
      subtick: 0,
      height: (i: number) => actors[i]!.position.y,
      facing: (i: number) => game.players[i]!.facing,
      shellBody: (i: number) => report.models[game.players[i]!.hero]?.box,
      groundAt: game.terrain.groundAt,
      reducedMotion,
      viewerTeam: local.combatant.team,
    };
    draws.push(
      ...combatEffectDraws(effects),
      ...combatAccentDraws(effects),
      ...hitDraws(effects),
      ...flyingShotDraws(effects),
      ...airArrowDraws(effects),
      ...trackingDaggerDraws(effects),
      ...graspDraws(effects),
      ...iceDraws(effects),
      ...thrownWeaponDraws(effects),
    );
    for (const shot of view.basicProjectiles) {
      const fx = heroFx(shot.hero)?.basic;
      draws.push({
        kind: 'shape',
        shape: 'sphere',
        center: { x: shot.x, y: shot.height ?? 1, z: shot.z },
        size: fx?.projectileSize ?? { x: 0.28, y: 0.28, z: 0.28 },
        yaw: Math.atan2(shot.dx, shot.dz),
        ink: { color: fx?.projectileColor ?? '#ffbf62', opacity: 1 },
      });
    }
    const markedTarget = (picked: CombatAim): Draw[] => {
      const i = aimedCombatant(picked);
      const p = i === undefined ? undefined : game.players[i];
      if (i === undefined || !p || p.combatant.respawn) return [];
      // The bar stands 0.25 m over the head; the arrow points down at it from above.
      const top = (report.models[p.hero]?.box.head ?? 1.8) + 0.25;
      const body = { position: actors[i]!.position, top };
      return aimTargetMarkDraws(picked, body, camera, seconds, reducedMotion);
    };
    if (aim) {
      const hologram = summonPreviewFrame({
        aim,
        hero: local.hero,
        casterOnScreen: focus,
        groundAt: game.terrain.groundAt,
        reducedMotion,
        seconds,
        model: (id) => report.models[id],
      });
      nodes.push(...hologram.nodes);
      draws.push(
        ...aimGuideDraws(
          aim,
          focus,
          typeof aim.target === 'number' ? actors[aim.target]?.position : undefined,
          game.terrain.groundAt,
        ),
        ...markedTarget(aim),
        ...hologram.draws,
      );
    }
    return { camera, nodes, draws };
  };
}
