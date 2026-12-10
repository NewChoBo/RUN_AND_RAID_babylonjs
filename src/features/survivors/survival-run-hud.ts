import { t } from '#content/locales/locale.ts';
import { characterFace } from '#content/characters/catalogs/character-assets.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import { heroKit, type HeroId } from '#game/heroes/hero-id.ts';
import type { SurvivalChoice, SurvivalRunView } from '#game/survivors/run/survival-run.ts';
import { survivalMaxRanks } from '#game/survivors/run/survival-run.ts';
import { fieldSkills, type FieldSkill } from '#game/session/field-session.ts';
import { dialogHeader } from '../../ui/dialog.ts';
import { createDrawCards, type DrawCard, type DrawCardRarity } from '../../ui/draw-cards.ts';
import { element, uiButton } from '../../ui/elements.ts';
import { uiIcon } from '../../ui/icons.ts';
import { battleIconIndex, setSkillIcon } from '../combat/skill-icon.ts';
import { kitSkillName } from '../combat/skill-names.ts';
import { survivalAugments } from '#content/survivors/augments.ts';
import { augmentIcon, augmentText, powerText } from './survival-augment-text.ts';
import '../../ui/styles/draw-cards.css';
import './survival-run-hud.css';

interface RunHudActions {
  /** Spend a skill point on `skill` on the next tick. */
  upgrade(skill: FieldSkill): void;
  /** Take the offered augment at `index` on the next tick. */
  choose(index: number): void;
  retry(): void;
  changeHero(): void;
  exit(): void;
}

/** How rare each kind of card reads: a hero's power is the rarest. */
const rarities: Readonly<Record<'stat' | 'special' | 'power', DrawCardRarity>> = {
  stat: 'common',
  special: 'rare',
  power: 'epic',
};
const tierNames = { stat: 'tierStat', special: 'tierSpecial', power: 'tierPower' } as const;

const roundNames = {
  horde: 'roundHorde',
  hazard: 'roundHazard',
  boss: 'roundBoss',
} as const;

/**
 * The run's readouts on the survival field: the round and its time at the top, level and
 * experience, the boss's health, the skill points to spend, and the result when the run ends.
 */
export function createSurvivalRunHud(
  parent: HTMLElement,
  hero: HeroId,
  run: SurvivalRunView,
  tickRate: number,
  actions: RunHudActions,
) {
  const top = element('section', parent);
  top.className = 'survival-run-top ui-surface';
  top.setAttribute('aria-live', 'polite');
  const round = element('strong', top);
  const phase = element('span', top);
  const time = element('span', top);
  time.className = 'survival-run-time';
  // Kills sit in the strip where the toolbar has no room for them (a short screen).
  const kills = element('span', top);
  kills.className = 'survival-run-kills';
  kills.append(uiIcon('kill'));
  const killCount = element('span', kills);

  const growth = element('section', parent);
  growth.className = 'survival-run-growth ui-surface';
  const level = element('strong', growth);
  const bar = element('div', growth);
  bar.className = 'survival-run-experience';
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-valuemin', '0');
  const fill = element('div', bar);
  const points = element('span', growth);
  const taken = element('p', parent);
  taken.className = 'survival-run-augments ui-surface';
  taken.hidden = true;

  const boss = element('section', parent);
  boss.className = 'survival-run-boss ui-surface';
  boss.hidden = true;
  element('strong', boss, t('survivors', 'boss'));
  const bossBar = element('div', boss);
  bossBar.className = 'survival-run-boss-bar';
  const bossFill = element('div', bossBar);

  const upgrades = element('section', parent);
  upgrades.className = 'survival-run-upgrades ui-surface';
  upgrades.setAttribute('aria-label', t('survivors', 'upgradeKeys'));
  upgrades.hidden = true;
  const upgradeButtons = fieldSkills.map((skill, index) => {
    const slot = index as Skill;
    const control = uiButton('', { action: () => actions.upgrade(skill), variant: 'compact' });
    const art = element('img', control);
    art.alt = '';
    setSkillIcon(art, hero, battleIconIndex(hero, slot));
    const rank = element('span', control);
    element('kbd', control, String(index + 1));
    upgrades.append(control);
    return { slot, control, rank };
  });

  // The pick of an augment: the run waits until one is taken, so it cannot be dismissed.
  const picker = element('dialog', parent);
  picker.className = 'ui-dialog survival-augment-picker';
  const { heading } = dialogHeader(picker, t('survivors', 'chooseAugment'), { dismissible: false });
  picker.addEventListener('cancel', (event) => event.preventDefault());
  const table = element('div', picker);
  table.className = 'survival-augment-table';
  const hand = createDrawCards(table, (index) => {
    picker.close();
    offered = '';
    actions.choose(index);
  });
  element('p', picker, t('survivors', 'chooseKeys')).className = 'survival-augment-keys';
  let offered = '';
  picker.addEventListener('keydown', (event) => {
    const index = ['Digit1', 'Digit2', 'Digit3'].indexOf(event.code);
    if (index < 0 || event.repeat) return;
    event.preventDefault();
    hand.pick(index);
  });
  function card(choice: SurvivalChoice, index: number): DrawCard {
    const power = choice.kind === 'power';
    const { name, info } = power ? powerText(hero, choice.power) : augmentText(choice.augment);
    const held = (power ? run.powerLevels : run.augmentLevels)[choice.id] ?? 0;
    const max = power ? choice.power.maxLevel : choice.augment.maxLevel;
    let emblem: Element;
    if (power) {
      // A power belongs to one skill and its card shows that skill; one over every attack
      // shows the hero.
      const art = document.createElement('img');
      art.alt = '';
      const slot = choice.power.slot;
      if (slot === 'all') art.src = characterFace(hero);
      else setSkillIcon(art, hero, battleIconIndex(hero, slot));
      emblem = art;
    } else emblem = uiIcon(augmentIcon(choice.augment));
    const tier = power ? 'power' : choice.augment.tier;
    return {
      rarity: rarities[tier],
      ribbon: t('survivors', tierNames[tier]),
      emblem,
      title: name,
      note: held
        ? t('survivors', 'augmentLevel', { level: held + 1 })
        : t('survivors', power ? 'powerNew' : 'augmentNew'),
      body: info,
      ...(max > 1 && { level: { held, max } }),
      key: String(index + 1),
    };
  }
  function offer() {
    const choices = run.choices;
    const key = choices?.map(({ id }) => id).join() ?? '';
    if (key === offered) return;
    offered = key;
    if (!choices) {
      if (picker.open) picker.close();
      hand.clear();
      return;
    }
    hand.deal(choices.map(card));
    picker.dataset.kind = choices[0]?.kind ?? 'augment';
    heading.textContent = t(
      'survivors',
      choices[0]?.kind === 'power' ? 'choosePower' : 'chooseAugment',
    );
    if (!picker.open) picker.showModal();
    // The cards are still rising into place: focusing must not scroll the dialog after them.
    (hand.element.firstElementChild as HTMLElement | null)?.focus({ preventScroll: true });
  }

  const result = element('dialog', parent);
  result.className = 'ui-dialog survival-run-result';
  let resultShown = false;

  const clock = (ticks: number) => {
    const total = Math.floor(ticks / tickRate);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  };
  const set = (node: HTMLElement, text: string) => {
    if (node.textContent !== text) node.textContent = text;
  };

  function showResult() {
    resultShown = true;
    const title = run.outcome === 'victory' ? t('survivors', 'victory') : t('field', 'defeat');
    dialogHeader(result, title, { dismissible: false });
    const facts = element('ul', result);
    facts.className = 'survival-run-facts';
    for (const fact of [
      t('survivors', 'resultRound', { round: run.round, rounds: run.rounds }),
      t('survivors', 'resultTime', { time: clock(run.elapsedTicks) }),
      t('survivors', 'resultLevel', { level: run.level }),
      t('field', 'kills', { value: run.kills }),
    ])
      element('li', facts, fact);
    const choices = element('div', result);
    choices.className = 'survival-run-choices';
    choices.append(
      uiButton(t('survivors', 'retry'), { action: actions.retry }),
      uiButton(t('survivors', 'changeHero'), { action: actions.changeHero }),
      uiButton(t('field', 'exit'), { action: actions.exit }),
    );
    result.showModal();
  }

  return {
    /** Read the run and repaint what changed. */
    paint(view: { readonly combatants: readonly { hp: number; stats: { hp: number } }[] }) {
      set(round, t('survivors', 'round', { round: run.round, rounds: run.rounds }));
      set(phase, t('survivors', run.phase === 'break' ? 'roundBreak' : roundNames[run.roundKind]));
      const left = run.phaseTicksLeft;
      set(time, left ? t('survivors', 'roundTime', { seconds: Math.ceil(left / tickRate) }) : '');
      set(killCount, String(run.kills));
      kills.setAttribute('aria-label', t('field', 'kills', { value: run.kills }));
      top.dataset.phase = run.phase;

      set(level, t('survivors', 'level', { level: run.level }));
      const share = Math.min(1, run.experience / Math.max(1, run.experienceToNext));
      fill.style.transform = `scaleX(${share})`;
      bar.setAttribute('aria-valuemax', String(run.experienceToNext));
      bar.setAttribute('aria-valuenow', String(run.experience));
      bar.setAttribute(
        'aria-label',
        t('survivors', 'experience', { current: run.experience, next: run.experienceToNext }),
      );
      set(points, run.skillPoints ? t('survivors', 'skillPoints', { count: run.skillPoints }) : '');

      const bossCombatant = run.bossSlot === undefined ? undefined : view.combatants[run.bossSlot];
      boss.hidden = !bossCombatant || bossCombatant.hp <= 0;
      if (bossCombatant)
        bossFill.style.transform = `scaleX(${Math.max(0, bossCombatant.hp / bossCombatant.stats.hp)})`;

      upgrades.hidden = !run.skillPoints || !!run.outcome;
      for (const { slot, control, rank } of upgradeButtons) {
        const max = survivalMaxRanks[slot];
        const current = run.skillRanks[slot];
        set(rank, `${current}/${max}`);
        const label = t('survivors', 'upgrade', {
          skill: kitSkillName(heroKit(hero), slot),
          rank: current,
          max,
        });
        if (control.getAttribute('aria-label') !== label) control.setAttribute('aria-label', label);
        control.disabled = current >= max;
      }
      const list = [
        ...Object.entries(run.powerLevels).map(([id, level]) => {
          const power = run.powers.find((known) => known.id === id);
          const name = power ? powerText(hero, power).name : id;
          return level > 1 ? `${name} ${level}` : name;
        }),
        ...Object.entries(run.augmentLevels).map(([id, level]) => {
          const augment = survivalAugments.find((known) => known.id === id);
          const name = augment ? augmentText(augment).name : id;
          return level > 1 ? `${name} ${level}` : name;
        }),
      ].join(' · ');
      taken.hidden = !list;
      set(taken, list ? `${t('survivors', 'augments')} · ${list}` : '');
      if (!run.outcome) offer();
      else if (picker.open) picker.close();
      if (run.outcome && !resultShown) showResult();
    },
  };
}
