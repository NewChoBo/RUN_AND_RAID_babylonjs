import { AIM_CONTROLS } from '#content/combat/aim-controls.ts';
import { t } from '#content/locales/locale.ts';
import { canUseRaidSkill, raidRunnerAimKind, raidSkill } from '#game/raid/heroes/hero-catalog.ts';
import type { RaidMatch, RaidTarget, Skill } from '#game/raid/raid-match.ts';
import type { openRaidCourse } from '../../../platform/browser/babylon/raid/raid-course.ts';
import {
  missedAimTarget,
  type AimPoint,
  type AimFeedback,
  type AimInput,
} from '../../combat/aim/aim-pad.ts';
import type { createRaidHud } from './raid-hud.ts';

type AimToken = { id: number; interruptions: number };
interface AimContext {
  readonly match: RaidMatch;
  readonly slot: number;
  readonly course: Pick<
    Awaited<ReturnType<typeof openRaidCourse>>,
    'placement' | 'directionPoint' | 'pickTarget' | 'showAim'
  >;
  readonly hud: Pick<
    ReturnType<typeof createRaidHud>,
    'aimPad' | 'update' | 'showSkillAim' | 'showFeedback' | 'togglePingMenu'
  >;
  readonly playing: boolean;
  readonly blocked: boolean;
  readonly tutorialSkill: Skill | 'all' | null | undefined;
  submit(payload: object, token?: AimToken): 'applied' | 'sent' | 'rejected';
  ping(target: RaidTarget): void;
}

export function createRaidBattleAim(canvas: HTMLCanvasElement, context: AimContext) {
  let keyboardSkill: Skill | null = null;
  let cursor: AimPoint | null = null;
  let pointerId: number | null = null;
  let interruptionsAtStart = 0;
  let aimId = 0;
  let awaitingHost = false;
  const activeSkill = () => keyboardSkill ?? context.hud.aimPad.skill;

  function begin(skill: Skill) {
    if (!context.playing || activeSkill() !== null || context.blocked) return false;
    const { match, slot, tutorialSkill } = context;
    if (tutorialSkill !== undefined && tutorialSkill !== 'all' && tutorialSkill !== skill)
      return false;
    const runner = match.runners[slot]!;
    if (!canUseRaidSkill(runner, skill)) return false;
    interruptionsAtStart = runner.castInterruptions;
    aimId++;
    awaitingHost = false;
    return true;
  }

  function resetKeyboard() {
    keyboardSkill = null;
    pointerId = null;
    awaitingHost = false;
  }

  function clear() {
    resetKeyboard();
    context.hud.aimPad.close();
    context.course.showAim(null);
  }

  function clearInterrupted() {
    if (
      activeSkill() === null ||
      context.match.runners[context.slot]!.castInterruptions === interruptionsAtStart
    )
      return false;
    clear();
    return true;
  }

  function pick(skill: Skill, input: AimInput): AimFeedback {
    const { match, slot, course } = context;
    const runner = match.runners[slot]!;
    const kind = raidRunnerAimKind(runner, skill);
    if ('dx' in input)
      return match.previewSkill(slot, skill, { x: runner.x + input.dx, z: runner.z + input.dz });
    const rule = raidSkill(runner.hero, skill);
    if (kind === 'direction' && rule.attack.kind !== 'projectile')
      return match.previewSkill(slot, skill, course.directionPoint(input));
    if (kind === 'field' || kind === 'leap' || kind === 'direction') {
      const { point, limitedCursor } = course.placement(
        input,
        runner,
        match.skillRange(slot, skill).range,
      );
      const aim = match.previewSkill(slot, skill, point);
      return kind === 'direction' ? aim : { ...aim, limitedCursor };
    }
    if (kind === 'pulse') return match.previewSkill(slot, skill, null);
    const side =
      kind === 'ward' ? 'allies' : rule.kind === 'target' && rule.allowAlly ? 'either' : 'enemies';
    const hit = course.pickTarget(
      input,
      side,
      AIM_CONTROLS.targetRadiusPx,
      (id) => match.previewSkill(slot, skill, null, id).status === 'ready',
    );
    return match.previewSkill(slot, skill, hit.point, hit.target);
  }

  function preview(skill: Skill, input: AimInput): AimFeedback {
    const aim = pick(skill, input);
    context.course.showAim(aim);
    const { match } = context;
    return {
      ...aim,
      targetLabel:
        typeof aim.target === 'number'
          ? aim.target === match.training?.dummySlot
            ? t('raid', 'trainingDummy')
            : t('raid', match.runners[aim.target]!.hero)
          : aim.target === 'wagon'
            ? t('raid', 'wagon')
            : undefined,
    };
  }

  function refreshKeyboard() {
    if (keyboardSkill === null) return;
    context.hud.showSkillAim(
      preview(keyboardSkill, cursor ?? { clientX: innerWidth / 2, clientY: innerHeight / 2 }),
    );
  }

  function drop(skill: Skill, input: AimInput) {
    if (!context.playing || activeSkill() !== skill || context.blocked) return false;
    const { hud, match, slot } = context;
    if (clearInterrupted()) {
      hud.update(match, null, slot);
      return false;
    }
    const hit = pick(skill, input);
    if (hit.status !== 'ready') {
      if (missedAimTarget(hit)) {
        clear();
        hud.update(match, null, slot);
      }
      return false;
    }
    const payload =
      hit.kind === 'direction' && hit.point
        ? { skill, dx: hit.point.x - hit.origin.x, dz: hit.point.z - hit.origin.z }
        : hit.kind === 'field' || hit.kind === 'leap'
          ? { skill, ...hit.point }
          : hit.kind === 'pulse'
            ? { skill }
            : hit.kind === 'ward'
              ? { skill, ally: hit.target }
              : { skill, target: hit.target };
    const result = context.submit(payload, { id: aimId, interruptions: interruptionsAtStart });
    if (result === 'sent') awaitingHost = true;
    if (result !== 'applied') return false;
    clear();
    hud.update(match, null, slot);
    return true;
  }

  const release = (event: PointerEvent) => {
    if (event.pointerId === pointerId) pointerId = null;
  };
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('lostpointercapture', release);
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return;
    cursor = { clientX: event.clientX, clientY: event.clientY };
    if (context.playing) refreshKeyboard();
  });
  canvas.addEventListener('pointerup', (event) => {
    if (pointerId !== event.pointerId) return;
    pointerId = null;
    if (context.playing && keyboardSkill !== null) drop(keyboardSkill, event);
  });
  canvas.addEventListener('pointerdown', (event) => {
    if (
      !context.playing ||
      keyboardSkill === null ||
      pointerId !== null ||
      event.defaultPrevented ||
      context.hud.aimPad.skill !== null ||
      event.button !== 0
    )
      return;
    pointerId = event.pointerId;
    canvas.setPointerCapture(event.pointerId);
  });

  return {
    get keyboardSkill() {
      return keyboardSkill;
    },
    activeSkill,
    begin,
    drop,
    preview,
    clear,
    clearInterrupted,
    resetKeyboard,
    resumeCursor(accepted: number) {
      aimId = Math.max(aimId, accepted);
    },
    forgetCursor() {
      cursor = null;
    },
    hidePreview() {
      pointerId = null;
      context.course.showAim(null);
    },
    resize() {
      cursor = pointerId = null;
      context.hud.aimPad.releaseContact();
    },
    refresh() {
      if (keyboardSkill !== null) refreshKeyboard();
      else context.hud.aimPad.refresh();
    },
    cast(skill: Skill) {
      if (!begin(skill)) return;
      const { match, slot, hud } = context;
      if (raidRunnerAimKind(match.runners[slot]!, skill) !== 'pulse') keyboardSkill = skill;
      else context.submit({ skill });
      hud.update(match, keyboardSkill, slot);
      refreshKeyboard();
    },
    repeat(skill: Skill) {
      if (!context.playing || activeSkill() !== null || context.blocked) return;
      const { match, slot, hud, tutorialSkill } = context;
      if (tutorialSkill !== undefined && tutorialSkill !== 'all') return;
      if (raidRunnerAimKind(match.runners[slot]!, skill) === 'pulse') return;
      const aim = match.previewRepeat(slot, skill);
      if (aim?.status === 'ready') context.submit({ skill, repeat: true });
      else hud.showFeedback(t('raid', aim ? 'repeatUnavailable' : 'repeatMissing'));
      hud.update(match, null, slot);
    },
    ping() {
      if (!context.playing || context.match.training || activeSkill() !== null || context.blocked)
        return;
      const { match, slot, tutorialSkill } = context;
      if (tutorialSkill !== undefined && tutorialSkill !== 'all') return;
      if (cursor && canvas.matches(':hover')) {
        const { target } = context.course.pickTarget(
          cursor,
          'enemies',
          AIM_CONTROLS.targetRadiusPx,
          (id) => match.canSeeTarget(slot, id),
        );
        if (target !== undefined) {
          context.ping(target);
          return;
        }
      }
      context.hud.togglePingMenu();
    },
    confirm(caster: number, skill: Skill, repeat: boolean) {
      if (caster !== context.slot || !awaitingHost || repeat || activeSkill() !== skill) return;
      clear();
      if (context.playing) context.hud.update(context.match, null, context.slot);
    },
  };
}
