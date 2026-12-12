import type { Draw, Frame } from '@run-and-raid/engine-core/contract/frame.ts';
import type { ModelSpec, StageSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import { createBonePoses } from '@run-and-raid/engine-core/runtime/bone-poses.ts';
import {
  decodeReport,
  encodeFrame,
  encodeModels,
  encodeStage,
  encodeWarm,
} from '@run-and-raid/engine-core/runtime/wire-codec.ts';
import {
  conformanceFrame,
  conformanceStage,
} from '@run-and-raid/engine-core/testing/conformance.ts';
import { createHeroPractice } from '#game/session/hero-practice.ts';
import type { PracticeEncounter, PracticeInput } from '#game/session/practice-session.ts';
import { HERO_IDS, type HeroId } from '#game/heroes/hero-id.ts';
import { battleOutfit } from '#content/characters/catalogs/battle-outfits.ts';
import { heroModelSpec, type HeroModelSource } from '#presentation/actors/hero-model.ts';
import { combatWarmSpec } from '#presentation/combat/effects/fx-preload.ts';
import { turretModelSpecs } from '#presentation/combat/effects/deployed/turrets.ts';
import { heroLegMask, LEGS_MASK } from '#presentation/actors/hero-rig.ts';
import { createPracticeScene, practiceStageSpec } from '#presentation/field/practice-scene.ts';
import { quarterDirection } from '#presentation/terrain/quarter-view.ts';
import type { AssetReport } from '@run-and-raid/engine-core/contract/report.ts';
import { characterFallbackModel } from '#content/characters/catalogs/character-assets.ts';
import { loadHeroes } from '#game/heroes/hero-catalog.ts';
import { createSurvivalRunField } from '#game/survivors/survival-practice.ts';
import { RaidMatch } from '#game/raid/raid-match.ts';
import { Deathmatch, teamDeathmatchSeats } from '#game/arena/deathmatch.ts';
import { arenaStageSpec, createArenaScene } from '#presentation/combat/arena-scene.ts';
import {
  createRaidPresentation,
  type RaidPresentationFrame,
} from '#presentation/raid/raid-presentation.ts';
import { createRaidScene, raidStageSpec } from '#presentation/raid/raid-scene.ts';
import { createThirdPersonCamera } from '#presentation/third-person/camera.ts';

interface UnityInput {
  right: number;
  forward: number;
  jump: boolean;
  auto: boolean;
  shoot: boolean;
  aimWorld: boolean;
  aimX: number;
  aimZ: number;
  skill: PracticeInput['skill'] | '';
}

/**
 * The hero's default outfit, as the page names it. Unity finds the model by its address among the
 * files setup.ps1 baked.
 */
function unityHeroModel(hero: HeroId): HeroModelSource {
  const outfit = battleOutfit(hero, hero + '/default');
  if (!outfit) return { url: characterFallbackModel(hero), authored: false, loop: 'run' };
  const loop = outfit.clips?.includes('run')
    ? 'run'
    : outfit.group === 'demonslayer' && outfit.clips?.includes('Animation')
      ? 'Animation'
      : undefined;
  return {
    url: outfit.model,
    outfitId: outfit.id,
    authored: true,
    ...(loop && { loop }),
    ...(outfit.clips && { clips: outfit.clips }),
  };
}

/**
 * Every hero's default model as the practice field asks for it, under the model id `hero <id>`,
 * with the turrets heroes deploy: what the build must carry so no hero shows a stand-in.
 */
export function heroModels() {
  return JSON.stringify(
    encodeModels(
      HERO_IDS.flatMap((hero) => {
        const source = unityHeroModel(hero);
        return [
          heroModelSpec('hero ' + hero, hero, source),
          ...turretModelSpecs([{ hero, outfit: source.outfitId }]),
        ];
      }).filter((model, index, all) => all.findIndex(({ id }) => id === model.id) === index),
    ),
  );
}

/**
 * The editor's and the standalone player's own session: the TS practice runs inside PuerTS and
 * hands Unity the same contract messages the page sends. Unity loads `stage`, answers with its
 * report, steps the session at its tick rate and draws one `frame` per rendered frame.
 */
export async function open(hero: HeroId = 'hammer', encounter: PracticeEncounter = 'slime') {
  const session = await createHeroPractice(hero, encounter);
  const model = unityHeroModel(hero);
  const spec = practiceStageSpec(hero, encounter, model, session.map, session.run?.pool);
  let scene: ReturnType<typeof createPracticeScene> | undefined;
  let previous = session.position;
  let previousHeight = session.height;
  let seconds = 0;
  let hits = { player: false, enemy: false };
  // Unity tells where the bones the frames asked for stood, as the page's stage driver hears it.
  const bones = createBonePoses();

  return {
    tickRate: session.tickRate,
    rulesVersion: session.rulesVersion,
    stage: JSON.stringify(encodeStage(spec)),
    /** What the match draws, for the stage to make ready before it starts. */
    warm: JSON.stringify(
      encodeWarm(
        combatWarmSpec([
          { hero, outfit: model.outfitId ?? null },
          ...session.combatView.combatants.map(({ hero }) => ({ hero })),
        ]),
      ),
    ),
    /** The stage's report: clip lengths and model boxes the frames are built from. */
    start(report: string) {
      scene = createPracticeScene(
        session,
        decodeReport(JSON.parse(report)),
        model.outfitId,
        { bonePoints: bones.bonePoints, enabled: () => true },
        (name) => name,
      );
    },
    /** The `Poses` Unity sent back after drawing the last frame. */
    poses(json: string) {
      bones.receive(JSON.parse(json));
    },
    frame(subtick: number, dt: number) {
      if (!scene) throw new Error('Start the session with the stage report first');
      seconds += dt;
      const position = session.position;
      const delta = { x: position.x - previous.x, z: position.z - previous.z };
      const { frame } = scene({
        position: { x: previous.x + delta.x * subtick, z: previous.z + delta.z * subtick },
        delta,
        height: previousHeight + (session.height - previousHeight) * subtick,
        seconds,
        subtick,
        dt,
        reducedMotion: false,
      });
      return JSON.stringify(encodeFrame(frame, bones.next()));
    },
    hud() {
      const snapshot = session.readSnapshot();
      return JSON.stringify({
        tick: snapshot.tick,
        combatants: snapshot.combatants.map((runner, slot) => ({
          ...runner,
          maxHp: session.combatView.combatants[slot]!.stats.hp,
        })),
        playerTookHit: hits.player,
        enemyTookHit: hits.enemy,
      });
    },
    step(input: UnityInput) {
      const { x, z } = session.position;
      // Without a cursor on the field, send no aim, as the web field does.
      const target = input.aimWorld ? { x: input.aimX, z: input.aimZ } : undefined;
      const skill = input.skill || undefined;
      const enemy = session.combatView.combatants[1];
      previous = session.position;
      previousHeight = session.height;
      session.step({
        move: quarterDirection(input.right, input.forward),
        aim: target && { x: target.x - x, z: target.z - z },
        target,
        jump: input.jump,
        auto: input.auto,
        shoot: input.shoot,
        skill,
        skillTarget: skill === 'r' && enemy && enemy.hp > 0 ? enemy.slot : undefined,
      });
      const { hits: taken, tick, height } = session.readSnapshot();
      hits = {
        player: taken.some(({ target, amount }) => target === 0 && amount < 0),
        enemy: taken.some(({ target, amount }) => target === 1 && amount < 0),
      };
      return JSON.stringify({ tick, height, ...hits });
    },
    releaseControls: () => session.releaseControls(),
  };
}

/** A mode's stage and the first frame its scene builder makes from the stage's report. */
interface ModeStage {
  readonly mode: string;
  readonly spec: StageSpec;
  frame(report: AssetReport): Frame;
}

/** A practice field at rest, with the view a player can turn when `look` is given. */
function fieldStage(
  mode: string,
  session: Awaited<ReturnType<typeof createHeroPractice>>,
  third = false,
): ModeStage {
  const hero = session.hero;
  const model = unityHeroModel(hero);
  const look = third ? createThirdPersonCamera()({ yaw: 0, pitch: 0 }) : undefined;
  return {
    mode,
    spec: practiceStageSpec(hero, session.encounter, model, session.map, session.run?.pool),
    frame: (report) =>
      createPracticeScene(
        session,
        report,
        model.outfitId,
      )({
        position: session.position,
        delta: { x: 0, z: 0 },
        height: session.height,
        seconds: 0,
        dt: 1 / 60,
        subtick: 0,
        reducedMotion: false,
        ...(look && { look }),
      }).frame,
  };
}

/**
 * Every mode's stage as its scene builder makes it, for the editor's check: the practice field,
 * a survival run with monsters, the medieval village and its third-person view (the map editor's
 * test play), the raid course and the team deathmatch courtyard. The stage driver has no list of
 * modes; this only proves that the files and draws each of them asks for are there.
 */
export async function modes() {
  const raidHeroes: HeroId[] = ['hammer', 'hammer', 'longshot', 'jade'];
  const arenaHeroes: HeroId[] = ['longshot', 'hammer', 'jade', 'longshot'];
  await loadHeroes([...raidHeroes, ...arenaHeroes]);
  const raid = new RaidMatch(raidHeroes);
  let presented: RaidPresentationFrame | undefined;
  const presentation = createRaidPresentation(
    (next) => {
      presented = next;
    },
    () => false,
  );
  const raidScene = createRaidScene({
    model: (hero) => unityHeroModel(hero),
    // Runners show their stand-in body until the stage loads their model, as in play.
    prepare: () => new Promise<AssetReport>(() => {}),
  });
  const arena = new Deathmatch(teamDeathmatchSeats(arenaHeroes));
  const third = createThirdPersonCamera();
  const stages: ModeStage[] = [
    fieldStage('practice', await createHeroPractice('hammer', 'slime')),
    fieldStage('survival run', await createSurvivalRunField('hammer')),
    fieldStage('village', await createHeroPractice('hammer', 'slime', 1, 'village')),
    fieldStage(
      'village third person',
      await createHeroPractice('hammer', 'slime', 1, 'village'),
      true,
    ),
    {
      mode: 'raid',
      spec: raidStageSpec(),
      frame() {
        presentation.render(raid, 1 / 60, 0, 0, []);
        return raidScene.frame(presented!, null).frame;
      },
    },
    {
      mode: 'team deathmatch',
      spec: arenaStageSpec(arena, unityHeroModel),
      frame: (report) =>
        createArenaScene(arena, 0, report, (yaw) => third({ yaw, pitch: 0 }))(
          {
            position: arena.players[0]!.position,
            height: 0,
            delta: { x: 0, z: 0 },
            seconds: 0,
            dt: 1 / 60,
            subtick: 0,
          },
          false,
        ),
    },
  ];
  return {
    stages: stages.map(({ mode, spec }) => ({ mode, stage: JSON.stringify(encodeStage(spec)) })),
    /** The first frame of a mode's scene, built from the report its stage answered. */
    frame(mode: string, report: string) {
      const stage = stages.find((entry) => entry.mode === mode);
      if (!stage) throw new Error('No stage for ' + mode);
      return JSON.stringify(encodeFrame(stage.frame(decodeReport(JSON.parse(report)))));
    },
  };
}

/** The hero model of the conformance scene, with the leg mask its layered pose names. */
const conformanceModel: ModelSpec = {
  id: 'hero',
  url: unityHeroModel('hammer').url,
  asset: 'hammer',
  scale: 1,
  masks: { [LEGS_MASK]: heroLegMask },
};

/**
 * The shared conformance scene with the kinds it leaves out: a label, a trail, a fog veil, a
 * patterned skin, a turned and a patterned disc, a wide and a shaped line and a shape on a bone.
 */
export function conformance(seconds = 0) {
  const base = conformanceFrame(conformanceModel, seconds, { tint: '#ffd0d0' });
  const extra: Draw[] = [
    {
      kind: 'label',
      anchor: { x: -5, y: 2.2, z: 3 },
      size: 0.4,
      lines: [[{ text: 'Unity', color: '#ffffff' }], [{ text: 'stage', color: '#ffd24d' }]],
      outline: '#101010',
    },
    {
      kind: 'trail',
      rows: [0, 1, 2, 3].map((row) => ({
        inner: { x: -1 + row * 0.5, y: 0.6, z: 4.5 },
        outer: { x: -1 + row * 0.5, y: 1.4, z: 4.8 },
        alpha: 1 - row / 4,
        along: row / 3,
      })),
      innerColor: '#ffffff',
      outerColor: '#4db8ff',
      innerOpacity: 0.9,
      outerOpacity: 0.3,
      roughness: 0.5,
    },
    {
      kind: 'veil',
      minX: 6,
      minZ: -6,
      cell: 1,
      columns: 3,
      rows: 3,
      color: '#000000',
      heights: new Float32Array(9),
      shade: Float32Array.from({ length: 9 }, (_, index) => index / 8),
      version: 1,
    },
    {
      kind: 'shape',
      shape: 'sphere',
      center: { x: -2.5, y: 1, z: 4.5 },
      size: { x: 1, y: 1, z: 1 },
      yaw: 0,
      surface: 'facets',
      ink: { color: '#4dff88', opacity: 0.7, blend: 'add' },
    },
    {
      kind: 'disc',
      center: { x: 2.5, y: 0.06, z: 4.5 },
      radius: 0.8,
      yaw: 0.6,
      ink: { color: '#ffd24d', opacity: 0.8, pattern: 'burst', roughness: 0.5, blend: 'add' },
    },
    {
      kind: 'polyline',
      points: [
        { x: -6, y: 0.06, z: -5.5 },
        { x: -3, y: 0.06, z: -5 },
        { x: 0, y: 0.06, z: -5.5 },
      ],
      closed: false,
      width: 0.3,
      ink: { color: '#c44dff', opacity: 0.8 },
    },
    {
      kind: 'polyline',
      points: [
        { x: 1, y: 0.06, z: -5.5 },
        { x: 3, y: 0.06, z: -5.5 },
      ],
      offsets: [
        { x: 0, y: 0, z: 0.1 },
        { x: 0, y: 0, z: 0.4 },
      ],
      closed: false,
      width: 0,
      ink: { color: '#4db8ff', opacity: 0.8 },
    },
    {
      kind: 'shape',
      shape: 'box',
      center: { x: 0, y: 0, z: 0 },
      size: { x: 0.2, y: 0.2, z: 0.2 },
      yaw: 0,
      surface: 'flat',
      ink: { color: '#ff4d4d', opacity: 1 },
      socket: { node: 0, bone: 'Bip001 R Hand' },
    },
  ];
  const frame: Frame = { ...base, draws: [...base.draws, ...extra] };
  return {
    stage: JSON.stringify(encodeStage(conformanceStage(conformanceModel))),
    frame: JSON.stringify(encodeFrame(frame)),
  };
}
