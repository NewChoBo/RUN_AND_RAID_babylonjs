import { raidText as t } from '../../../content/locales/run-and-raid.ts';
import { uiText } from '../../../content/locales/ui.ts';
import { RAID_SHORTCUTS } from '../../../content/raid/battle/controls.ts';
import { devicePreferences, keyLabel } from '../../../platform/browser/device/preferences.ts';
import { button, element } from '../../../ui/elements.ts';
import { raidTutorialSteps, type RaidTutorialStep } from './raid-tutorial.ts';
import './raid-tutorial.css';

const prompts = {
  move: ['tutorialMove', 'tutorialMoveHint'],
  walk: ['tutorialWalk', 'tutorialWalkHint'],
  basic: ['tutorialBasic', 'tutorialBasicHint'],
  aim: ['tutorialAim', 'tutorialAimHint'],
  skill: ['tutorialSkill', 'tutorialSkillHint'],
  ultimate: ['tutorialUltimate', 'tutorialUltimateHint'],
  dodge: ['tutorialDodge', 'tutorialDodgeHint'],
  dodgeJump: ['tutorialJumpNow', 'tutorialJumpNowHint'],
  dodgeAir: ['tutorialDodgeAir', 'tutorialDodgeAirHint'],
  duel: ['tutorialDuel', 'tutorialDuelHint'],
  defeat: ['tutorialDefeat', 'tutorialDefeatHint'],
  complete: ['tutorialComplete', 'tutorialCompleteHint'],
} as const;
const skillSlot = { aim: 1, skill: 0, ultimate: 3 } as const;

export function createRaidTutorialHud(root: HTMLElement, leave: () => void, retry: () => void) {
  const panel = element('section', root);
  panel.className = 'raid-tutorial';
  panel.setAttribute('aria-label', uiText('tutorial'));
  const status = element('div', panel);
  status.className = 'raid-tutorial-status';
  status.setAttribute('aria-live', 'polite');
  const progress = element('span', status);
  const title = element('h2', status);
  const hint = element('p', status);
  const retryButton = button(panel, t('tutorialRetry'), retry);
  const exit = button(panel, t('backToLobby'), leave);
  let current: RaidTutorialStep | undefined;
  panel.hidden = true;

  return (step?: RaidTutorialStep) => {
    if (step === current) return;
    current = step;
    panel.hidden = !step;
    if (!step) {
      delete root.dataset.tutorial;
      return;
    }
    root.dataset.tutorial = step;
    const complete = step === 'complete';
    const defeat = step === 'defeat';
    const [heading, instruction] = prompts[step];
    const keys = devicePreferences.get().bindings;
    const slot = step === 'aim' || step === 'skill' || step === 'ultimate' ? skillSlot[step] : null;
    progress.hidden = complete || defeat;
    if (!complete && !defeat) {
      const goal = step === 'dodgeJump' || step === 'dodgeAir' ? 'dodge' : step;
      progress.textContent = `${raidTutorialSteps.indexOf(goal) + 1} / ${raidTutorialSteps.length}`;
    }
    title.textContent = t(heading);
    hint.textContent = t(instruction, {
      left: keyLabel(keys.left),
      right: keyLabel(keys.right),
      back: keyLabel(keys.back),
      jump: keyLabel(keys.jump),
      key: slot === null ? '' : keyLabel(RAID_SHORTCUTS.skills[slot]),
    });
    retryButton.hidden = !defeat;
    exit.hidden = !complete && !defeat;
  };
}
