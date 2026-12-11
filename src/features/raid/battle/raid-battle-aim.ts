import { AIM_CONTROLS } from '#content/combat/aim-controls.ts';
import { t } from '#content/locales/locale.ts';
import { canUseHeroSkill, heroSkillAimKind, heroSkill } from '#game/heroes/hero-catalog.ts';
import type { CombatAim, CombatTarget, Skill } from '#game/combat/combat-state.ts';
import type { RaidMatch } from '#game/raid/raid-match.ts';
import type { RaidStage } from '../../../platform/browser/rendering/raid/raid-stage.ts';
import {
  missedAimTarget,
  type AimPoint,
  type AimFeedback,
  type AimInput,
} from '../../combat/aim/aim-pad.ts';
import { createSkillDragAim } from '../../combat/aim/skill-drag-aim.ts';
import { aimCandidates, canPressSkill, type AimBody } from '#presentation/combat/aim/drag-aim.ts';
import type { createRaidHud } from './raid-hud.ts';

type AimToken = { id: number; interruptions: number };
interface AimContext {
  readonly match: RaidMatch;
  readonly slot: number;
  readonly course: Pick<RaidStage, 'placement' | 'directionPoint' | 'pickTarget' | 'showAim'>;
  readonly hud: Pick<
    ReturnType<typeof createRaidHud>,
    'aimPad' | 'update' | 'showSkillAim' | 'showFeedback' | 'togglePingMenu'
  >;
  readonly playing: boolean;
  readonly blocked: boolean;
  readonly tutorialSkill: Skill | 'all' | null | undefined;
  /** Whether skill buttons are aimed by dragging them. */
  readonly dragAim: boolean;
  submit(payload: object, token?: AimToken): 'applied' | 'sent' | 'rejected';
  ping(target: CombatTarget): void;
}

export function createRaidBattleAim(canvas: HTMLCanvasElement, context: AimContext) {
  let keyboardSkill: Skill | null = null;
  /** An instant chain whose key is held down: it shows its links and casts when let go. */
  let heldChain: Skill | null = null;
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
    const runner = match.combatants[slot]!;
    if (!canUseHeroSkill(runner, skill)) return false;
    interruptionsAtStart = runner.castInterruptions;
    aimId++;
    awaitingHost = false;
    return true;
  }

  function resetKeyboard() {
    keyboardSkill = heldChain = null;
    pointerId = null;
    awaitingHost = false;
  }

  function clear() {
    resetKeyboard();
    context.hud.aimPad.close();
    context.course.showAim(null);
  }

  /** Cast an instant skill, or say there is nothing near for it to strike. */
  function castInstant(skill: Skill) {
    const { match, slot, hud } = context;
    if (missedAimTarget(match.previewSkill(slot, skill, null)))
      hud.showFeedback(t('aim', 'noTarget'));
    else context.submit({ skill });
  }

  function clearInterrupted() {
    if (
      activeSkill() === null ||
      context.match.combatants[context.slot]!.castInterruptions === interruptionsAtStart
    )
      return false;
    clear();
    return true;
  }

  function pick(skill: Skill, input: AimInput): AimFeedback {
    const { match, slot, course } = context;
    const runner = match.combatants[slot]!;
    const kind = heroSkillAimKind(runner.hero, skill);
    if ('dx' in input)
      return match.previewSkill(slot, skill, { x: runner.x + input.dx, z: runner.z + input.dz });
    const rule = heroSkill(runner.hero, skill);
    if (kind === 'direction' && rule.attack.kind !== 'projectile')
      return match.previewSkill(slot, skill, course.directionPoint(input, runner));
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

  function labelled(aim: CombatAim): AimFeedback {
    const { match } = context;
    return {
      ...aim,
      targetLabel:
        typeof aim.target === 'number'
          ? aim.target === match.training?.dummySlot
            ? t('raid', 'trainingDummy')
            : t('combat', match.combatants[aim.target]!.hero)
          : aim.target === 'wagon'
            ? t('raid', 'wagon')
            : undefined,
    };
  }

  function preview(skill: Skill, input: AimInput): AimFeedback {
    const aim = pick(skill, input);
    context.course.showAim(aim);
    return labelled(aim);
  }

  /** The living bodies the local runner sees, itself first. */
  function bodies() {
    const { match, slot } = context;
    const runner = match.combatants[slot]!;
    const found: AimBody<CombatTarget>[] = [{ id: slot, x: runner.x, z: runner.z, enemy: false }];
    const add = (id: CombatTarget, enemy: boolean) => {
      const point = match.actionTargetPoint(slot, id);
      if (point) found.push({ id, x: point.x, z: point.z, enemy });
    };
    for (const other of match.combatants) {
      if (other.slot === slot || other.respawn) continue;
      const enemy = other.team !== runner.team;
      if (!enemy || match.canSeeTarget(slot, other.slot)) add(other.slot, enemy);
    }
    if (match.canSeeTarget(slot, 'wagon')) add('wagon', true);
    return found;
  }

  const runner = () => context.match.combatants[context.slot]!;
  /** Skill buttons dragged as sticks. The chase camera looks up the road: screen up is +Z. */
  const drag = createSkillDragAim<CombatTarget>({
    enabled: () => context.dragAim,
    kind: (skill) => heroSkillAimKind(runner().hero, skill),
    origin: () => ({ x: runner().x, z: runner().z }),
    facing: () => runner().yaw,
    range: (skill) => context.match.skillRange(context.slot, skill).range,
    candidates(skill) {
      const { match, slot } = context;
      return aimCandidates(
        heroSkillAimKind(runner().hero, skill),
        runner(),
        match.skillRange(slot, skill).range,
        bodies(),
        canUseHeroSkill(runner(), skill)
          ? (id) => match.previewSkill(slot, skill, null, id).status === 'ready'
          : undefined,
      );
    },
    direction: (right, up) => ({ x: right, z: up }),
    canPress(skill) {
      const { tutorialSkill, match } = context;
      return (
        context.playing &&
        !context.blocked &&
        activeSkill() === null &&
        (tutorialSkill === undefined || tutorialSkill === 'all' || tutorialSkill === skill) &&
        canPressSkill(runner(), skill, heroSkill(runner().hero, skill), match.tickRate)
      );
    },
    inspect: (skill, { point, target }) =>
      context.match.previewSkill(context.slot, skill, point, target),
    show(aim) {
      context.course.showAim(aim);
      if (aim) context.hud.showSkillAim(labelled(aim));
    },
    cast(skill, { point, target }) {
      const { match, slot, hud } = context;
      const kind = heroSkillAimKind(runner().hero, skill);
      const payload =
        kind === 'pulse'
          ? { skill }
          : kind === 'ward'
            ? { skill, ally: target }
            : kind === 'target'
              ? { skill, target }
              : kind === 'direction'
                ? point && { skill, dx: point.x - runner().x, dz: point.z - runner().z }
                : point && { skill, x: point.x, z: point.z };
      const sent = !!payload && context.submit(payload) !== 'rejected';
      hud.update(match, null, slot);
      return sent;
    },
    feedback: (text) => context.hud.showFeedback(text),
  });

  function refreshKeyboard() {
    if (heldChain !== null) {
      context.course.showAim(context.match.previewSkill(context.slot, heldChain, null));
      return;
    }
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
    drag,
    /** Whether a preview is on screen that the moving course has to follow. */
    previewing: () => activeSkill() !== null || heldChain !== null || drag.aiming,
    refresh() {
      if (keyboardSkill !== null || heldChain !== null) refreshKeyboard();
      else if (drag.aiming) drag.refresh();
      else context.hud.aimPad.refresh();
    },
    cast(skill: Skill) {
      if (!begin(skill)) return;
      const { match, slot, hud } = context;
      if (heroSkillAimKind(match.combatants[slot]!.hero, skill) !== 'pulse') keyboardSkill = skill;
      else if (match.previewSkill(slot, skill, null).links) heldChain = skill;
      else castInstant(skill);
      hud.update(match, keyboardSkill, slot);
      refreshKeyboard();
    },
    release(skill: Skill) {
      if (heldChain !== skill) return;
      heldChain = null;
      context.course.showAim(null);
      if (context.playing && !context.blocked) castInstant(skill);
      context.hud.update(context.match, keyboardSkill, context.slot);
    },
    repeat(skill: Skill) {
      if (!context.playing || activeSkill() !== null || context.blocked) return;
      const { match, slot, hud, tutorialSkill } = context;
      if (tutorialSkill !== undefined && tutorialSkill !== 'all') return;
      if (heroSkillAimKind(match.combatants[slot]!.hero, skill) === 'pulse') return;
      const aim = match.previewRepeat(slot, skill);
      if (aim?.status === 'ready') context.submit({ skill, repeat: true });
      else hud.showFeedback(t('combat', aim ? 'repeatUnavailable' : 'repeatMissing'));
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
