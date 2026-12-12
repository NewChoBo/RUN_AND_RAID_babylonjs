// Runs in a page served by the Vite dev server. Opens a renderer on one scripted session, so the
// capture tool and the live comparison page drive the same scenes with the same input.
// docs/architecture/ENGINE.md#검증

export const stages = {
  survival: ['babylon', 'unity'],
  raid: ['babylon'],
  // The contract's own scene, on engines with a stage driver.
  conformance: ['babylon', 'unity'],
};

const skillKeys = ['q', 'w', 'e', 'r'];

/** One scripted session for every mode: stand, run, then aim and cast each skill. */
export const timeline = [
  { ticks: 60, shot: 'idle' },
  { ticks: 30, move: true, shot: 'run' },
  ...skillKeys.flatMap((key, skill) => [
    { ticks: 6, aim: skill, shot: `${key}-aim` },
    { ticks: 5, cast: skill, shot: `${key}-early` },
    { ticks: 8, shot: `${key}-late` },
    { ticks: 17 },
  ]),
];

/** The conformance scene's shots: a name, the model's stride time and the look of its node. */
export const conformanceShots = [
  ['stride-a', 0.1],
  ['stride-b', 0.5],
  ['tinted', 0.5, { tint: '#ff7a5c', opacity: 0.6 }],
];

/** A survival view on a hammer-and-slime session. */
async function openSurvival(renderer, canvas) {
  const [
    { createHeroPractice },
    { stageRenderers },
    { fieldSkills },
    { openPracticeRenderer, practiceStage },
    { stageViewOptions },
    { stageRequirements },
  ] = await Promise.all([
    import('/src/game/session/hero-practice.ts'),
    import('/src/platform/browser/rendering/battle-renderer.ts'),
    import('/src/game/session/field-session.ts'),
    import('/src/platform/browser/rendering/practice-renderer.ts'),
    import('/src/platform/browser/rendering/stage-options.ts'),
    import('/packages/engine-core/src/runtime/stage-requirements.ts'),
  ]);
  const practice = await createHeroPractice('hammer', 'slime');
  const offered = await stageRenderers(stageRequirements(practiceStage(practice).spec));
  if (!offered.includes(renderer)) return null;
  // The page's own stage, without its render loop: frames are presented tick by tick below.
  const { stage } = await openPracticeRenderer(
    renderer,
    canvas,
    new globalThis.AbortController().signal,
    practice,
    stageViewOptions(),
    () => false,
  );
  const preview = (skill) => {
    const combatants = practice.combatView.combatants;
    const team = combatants[practice.playerSlot].team;
    const enemy = combatants.find((runner) => runner.team !== team && !runner.respawn);
    return practice.previewSkill(skill, enemy ? { x: enemy.x, z: enemy.z } : null, enemy?.slot);
  };
  let seconds = 0;
  let shown;
  function draw(previous, height) {
    const { x, z } = practice.position;
    shown = {
      position: previous,
      delta: { x: x - previous.x, z: z - previous.z },
      height,
      seconds,
      dt: 1 / practice.tickRate,
      subtick: 0,
    };
    stage.present(shown);
  }
  draw(practice.position, practice.height);
  return {
    step({ move, aim, cast }) {
      const previous = practice.position;
      const height = practice.height;
      let status;
      let queued;
      if (cast !== undefined) {
        const { point, target, status: ready } = preview(cast);
        status = ready;
        stage.showAim(null);
        queued = {
          skill: fieldSkills[cast],
          target: point ?? undefined,
          skillTarget: typeof target === 'number' ? target : undefined,
        };
      }
      practice.step({
        move: move ? { x: 0.8, z: 0.6 } : { x: 0, z: 0 },
        auto: true,
        shoot: false,
        jump: false,
        ...queued,
      });
      if (aim !== undefined) {
        const next = preview(aim);
        status = next.status;
        stage.showAim(next);
      }
      seconds += 1 / practice.tickRate;
      draw(previous, height);
      return { tick: practice.tick, status };
    },
    // Drawing again without a step shows the same tick: no time passes for its motion.
    redraw: () => stage.present({ ...shown, dt: 0 }),
  };
}

/**
 * A raid course on a two-against-two match. `heroes` replaces the default line-up. With
 * `nearRival`, a skill cast around oneself finds a rival standing within its reach.
 */
async function openRaid(renderer, canvas, heroes, nearRival = false) {
  const [{ raidEngine }, { RaidMatch }, { loadHeroes, heroSkill }] = await Promise.all([
    import('/src/platform/browser/rendering/raid/raid-engine.ts'),
    import('/src/game/raid/raid-match.ts'),
    import('/src/game/heroes/hero-catalog.ts'),
  ]);
  const engine = raidEngine(renderer);
  if (engine.renderer !== renderer) return null;
  const course = await engine.openRaidStage(
    canvas,
    () => {},
    new globalThis.AbortController().signal,
  );
  const lineup = heroes ?? ['hammer', 'abyss', 'longshot', 'jade'];
  await loadHeroes(lineup);
  await Promise.all(lineup.map((hero) => course.prepareRunner(hero)));
  const match = new RaidMatch(lineup, course.viewAspect);
  const player = match.combatants[0];
  const enemy = () =>
    match.combatants.find((runner) => runner.team !== player.team && runner.hp > 0);
  const preview = (skill) => {
    const target = enemy();
    return match.previewSkill(0, skill, target ? { x: target.x, z: target.z } : null, target?.slot);
  };
  const render = () => course.render(match, 1 / match.tickRate, 0, 0, []);
  render();
  return {
    step({ move, aim, cast, rival, jump, selfTarget, aimAtRival, rivalPulse }) {
      let status;
      // A capture can hold the rivals where it wants them: `away` sends them out of reach, a
      // point stands the nearest one that far from the player.
      if (rival) {
        const foes = match.combatants.filter((runner) => runner.team !== player.team);
        if (rival === 'away')
          for (const foe of foes) Object.assign(foe, { x: player.x, z: player.z - 40 });
        else if (foes[0]) Object.assign(foes[0], { x: player.x + rival.x, z: player.z + rival.z });
      }
      // Keep the ultimate castable; the session is too short to charge it.
      player.rage = 100;
      if (jump) match.jump(0);
      if (rivalPulse !== undefined && !match.cast(enemy()?.slot, rivalPulse))
        throw new Error('The rival could not trigger the guard');
      match.move(0, move ? 0.5 : 0, 0);
      if (cast !== undefined) {
        const { kind, steeringCast } = heroSkill(player.hero, cast);
        const target = enemy();
        // A skill cast around oneself is shown hitting someone: stand the rival within its reach.
        if (kind === 'pulse' && target && nearRival && !rival)
          Object.assign(target, { x: player.x + 1.1, z: player.z + 1.1 });
        let input;
        if (!steeringCast) {
          switch (kind) {
            case 'target':
              input = selfTarget ? player.slot : target?.slot;
              break;
            case 'ward':
              input = player.slot;
              break;
            case 'direction':
              input =
                aimAtRival && target && (target.x !== player.x || target.z !== player.z)
                  ? { dx: target.x - player.x, dz: target.z - player.z }
                  : { dx: 0, dz: 1 };
              break;
            case 'field':
            case 'leap':
              if (target) input = { x: target.x, z: target.z };
              break;
          }
        }
        status = match.cast(0, cast, input) ? 'cast' : 'refused';
        course.showAim(null);
      }
      match.step();
      if (aim !== undefined) {
        const next = preview(aim);
        status = next.status;
        course.showAim(next);
      }
      render();
      return { tick: match.tick, status };
    },
    // Drawing again without a step shows the same tick.
    redraw: () => course.render(match, 0, 0, 0, []),
  };
}

/**
 * The conformance stage on a renderer's stage driver, with the hammer as its model. `pose` draws
 * the scene with the model at a stride time and look, and returns where the shared viewport
 * expects each ground marker.
 */
async function openConformance(renderer, canvas) {
  const [
    { practiceEngine },
    { stageRenderOptions, stageViewOptions },
    { openStage },
    { conformanceColors, conformanceFrame, conformanceMarkers, conformanceStage },
    { practiceStageSpec },
    { heroModelSource },
  ] = await Promise.all([
    import('/src/platform/browser/rendering/battle-renderer.ts'),
    import('/src/platform/browser/rendering/stage-options.ts'),
    import('/packages/engine-core/src/runtime/stage-session.ts'),
    import('/packages/engine-core/src/testing/conformance.ts'),
    import('/src/presentation/field/practice-scene.ts'),
    import('/src/platform/browser/assets/hero-model-source.ts'),
  ]);
  const load = practiceEngine(renderer).driver;
  if (!load) return null;
  const [model] = practiceStageSpec('hammer', 'practice', heroModelSource('hammer')).models;
  const session = await openStage(
    await load(),
    canvas,
    conformanceStage(model),
    stageRenderOptions(canvas, stageViewOptions(), false),
    new globalThis.AbortController().signal,
    () => canvas.getBoundingClientRect(),
  );
  const markers = conformanceMarkers();
  let shown = [0];
  const pose = (seconds, look) => {
    shown = [seconds, look];
    session.present(conformanceFrame(model, seconds, look));
    return markers.map((marker, index) => ({
      index,
      color: conformanceColors[index % conformanceColors.length],
      ...session.viewport.project(marker),
    }));
  };
  return { pose, redraw: () => void pose(...shown) };
}

const openers = { survival: openSurvival, raid: openRaid, conformance: openConformance };

/**
 * Open `renderer` on the scripted session of `mode`. Null when the renderer cannot show it here.
 * Survival and raid sessions advance with `step`; the conformance scene is drawn with `pose`.
 */
export const openScripted = (mode, renderer, canvas, heroes, nearRival) =>
  openers[mode](renderer, canvas, heroes, nearRival);
