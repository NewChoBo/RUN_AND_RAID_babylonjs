import { officialGuides } from '#content/characters/catalogs/official-guides.ts';
import {
  DEFENSE_GRADES,
  defenseGradeReduction,
  magicGradeReduction,
  type DefenseGrade,
} from '#content/combat/hero-defenses.ts';
import { bonusText } from '#content/items/stat-labels.ts';
import { getLocale, t } from '#content/locales/locale.ts';
import type { CombatLoadout, CombatModifiers } from '#game/combat/combat-loadout.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import {
  formatHitSequence,
  loadHeroStatSheet,
  type HeroStatSheet,
  type StatValue,
} from '#presentation/combat/hero-sheet.ts';
import type { MeasuredSkill } from '#presentation/combat/skill-measurement.ts';
import { dialogHeader } from '../../ui/dialog.ts';
import { element, uiButton } from '../../ui/elements.ts';
import { mountTabs } from '../../ui/tabs.ts';
import { battleIconIndex, setSkillIcon } from './skill-icon.ts';
import { kitSkillName } from './skill-names.ts';
import './hero-stat-sheet.css';

export interface HeroStatSheetOptions {
  /** Show a compact stat grid with an expand button for the full skill breakdown. */
  readonly compact?: boolean;
  /** Optional mode-supplied formatter for objective damage scaling (e.g. Raid wagon damage). */
  readonly objectiveDamageLabel?: (scale: number) => string;
  /** Initial reference target defense grade (default: 3). */
  readonly initialTargetGrade?: DefenseGrade;
}

export interface HeroStatSheetInput {
  readonly modifiers?: CombatModifiers;
  readonly loadout?: CombatLoadout;
}

const slotLetters = ['Q', 'W', 'E', 'R'] as const;

function formatter(maximumFractionDigits: number) {
  return new Intl.NumberFormat(getLocale(), { maximumFractionDigits });
}

function formatStatDelta(
  stat: StatValue,
  formatValue: (value: number) => string,
): { text: string; changed: boolean } {
  if (!stat.changed) return { text: formatValue(stat.base), changed: false };
  return {
    text: t('heroStats', 'deltaArrow', {
      base: formatValue(stat.base),
      current: formatValue(stat.current),
    }),
    changed: true,
  };
}

function gradeBadge(grade: number | undefined, published = true) {
  if (grade === undefined) return null;
  const badge = document.createElement('span');
  badge.className = published ? 'hero-stat-grade' : 'hero-stat-grade hero-stat-grade--estimated';
  badge.textContent = t('heroStats', published ? 'chartGrade' : 'estimatedGrade', { grade });
  return badge;
}

function addStatCell(
  grid: HTMLElement,
  label: string,
  primary: { text: string; changed: boolean },
  options: {
    grade?: number;
    published?: boolean;
    subtext?: string;
    wide?: boolean;
  } = {},
) {
  const item = element('div', grid);
  item.className = options.wide ? 'hero-stat-item hero-stat-item--wide' : 'hero-stat-item';
  const head = element('dt', item);
  element('span', head, label);
  const badge = gradeBadge(options.grade, options.published);
  if (badge) head.append(badge);
  const value = element('dd', item);
  const strong = element('strong', value, primary.text);
  if (primary.changed) strong.classList.add('hero-stat-changed');
  if (options.subtext) element('small', value, options.subtext);
}

function renderSkillEffects(
  list: HTMLElement,
  skill: MeasuredSkill,
  fmt1: Intl.NumberFormat,
  fmt2: Intl.NumberFormat,
  objectiveDamageLabel?: (scale: number) => string,
) {
  const addChip = (text: string, tone?: 'control' | 'support' | 'buff' | 'note') => {
    const chip = element('li', list, text);
    if (tone) chip.dataset.tone = tone;
  };
  const { effects } = skill;
  if (skill.projectileCount)
    addChip(t('heroStats', 'projectilesCount', { count: skill.projectileCount }), 'note');
  if (skill.repeatHitScale !== undefined)
    addChip(
      t('heroStats', 'repeatHitScale', { percent: fmt1.format(skill.repeatHitScale * 100) }),
      'note',
    );
  if (skill.pierceScale !== undefined)
    addChip(
      t('heroStats', 'pierceScale', { percent: fmt1.format(skill.pierceScale * 100) }),
      'note',
    );
  else if (skill.pierces) addChip(t('heroStats', 'pierces'), 'note');
  if (skill.piercesShield) addChip(t('heroStats', 'piercesShield'), 'note');
  if (skill.recasts) addChip(t('heroStats', 'recasts', { count: skill.recasts }), 'note');
  if (skill.objectiveDamageScale !== undefined && objectiveDamageLabel)
    addChip(objectiveDamageLabel(skill.objectiveDamageScale), 'note');

  if (effects.slow) {
    addChip(
      t('heroStats', effects.slow.stacking ? 'stackingSlowEffect' : 'slowEffect', {
        percent: fmt1.format(effects.slow.percent),
        seconds: fmt2.format(effects.slow.seconds),
      }),
      'control',
    );
  }
  if (effects.stunSeconds)
    addChip(t('heroStats', 'stunEffect', { seconds: fmt2.format(effects.stunSeconds) }), 'control');
  if (effects.silenceSeconds)
    addChip(
      t('heroStats', 'silenceEffect', { seconds: fmt2.format(effects.silenceSeconds) }),
      'control',
    );
  if (effects.confuseSeconds)
    addChip(
      t('heroStats', 'confuseEffect', { seconds: fmt2.format(effects.confuseSeconds) }),
      'control',
    );
  if (effects.blindSeconds)
    addChip(
      t('heroStats', 'blindEffect', { seconds: fmt2.format(effects.blindSeconds) }),
      'control',
    );
  if (effects.tauntSeconds)
    addChip(
      t('heroStats', 'tauntEffect', { seconds: fmt2.format(effects.tauntSeconds) }),
      'control',
    );
  if (effects.knockUpSeconds)
    addChip(
      t('heroStats', 'knockUpEffect', { seconds: fmt2.format(effects.knockUpSeconds) }),
      'control',
    );
  if (effects.forcedMotion === 'push') addChip(t('heroStats', 'pushEffect'), 'control');
  if (effects.forcedMotion === 'pull') addChip(t('heroStats', 'pullEffect'), 'control');
  if (effects.defenseBreak)
    addChip(
      t('heroStats', 'defenseBreakEffect', {
        armor: fmt1.format(effects.defenseBreak.armor),
        mr: fmt1.format(effects.defenseBreak.magicResistance),
        seconds: fmt2.format(effects.defenseBreak.seconds),
      }),
      'control',
    );
  if (effects.healSelf)
    addChip(t('heroStats', 'healSelfEffect', { amount: fmt1.format(effects.healSelf) }), 'support');
  if (effects.healAlly)
    addChip(t('heroStats', 'healAllyEffect', { amount: fmt1.format(effects.healAlly) }), 'support');
  if (effects.barrier) {
    addChip(
      t(
        'heroStats',
        effects.barrier.target === 'ally' ? 'barrierAllyEffect' : 'barrierSelfEffect',
        {
          amount: fmt1.format(effects.barrier.amount),
          seconds: fmt2.format(effects.barrier.seconds),
        },
      ),
      'support',
    );
  }
  if (effects.controlImmunitySeconds)
    addChip(
      t('heroStats', 'controlImmuneEffect', {
        seconds: fmt2.format(effects.controlImmunitySeconds),
      }),
      'buff',
    );
  if (effects.concealmentSeconds)
    addChip(
      t('heroStats', 'concealEffect', { seconds: fmt2.format(effects.concealmentSeconds) }),
      'buff',
    );
  if (effects.hasteSeconds)
    addChip(t('heroStats', 'hasteEffect', { seconds: fmt2.format(effects.hasteSeconds) }), 'buff');
  if (effects.damageDealtBuff)
    addChip(
      t('heroStats', 'damageBuffEffect', {
        percent: fmt1.format(effects.damageDealtBuff.percent),
        seconds: fmt2.format(effects.damageDealtBuff.seconds),
      }),
      'buff',
    );
  if (effects.damageTakenReductionPercent)
    addChip(
      t('heroStats', 'damageReductionEffect', {
        percent: fmt1.format(effects.damageTakenReductionPercent),
      }),
      'buff',
    );
  if (effects.defenseRaisePercent)
    addChip(
      t('heroStats', 'defenseRaiseEffect', { percent: fmt1.format(effects.defenseRaisePercent) }),
      'buff',
    );
  if (effects.phasedSeconds)
    addChip(
      t('heroStats', 'phasedEffect', { seconds: fmt2.format(effects.phasedSeconds) }),
      'buff',
    );
}

function renderSkillCard(
  parent: HTMLElement,
  sheet: HeroStatSheet,
  skill: MeasuredSkill,
  targetGrade: DefenseGrade,
  objectiveDamageLabel?: (scale: number) => string,
) {
  const fmt1 = formatter(1);
  const fmt2 = formatter(2);
  const shieldMode = skill.mode === 'shield';
  const card = element('article', parent);
  card.className = 'hero-skill-card';
  card.dataset.slot = String(skill.slot);

  const head = element('header', card);
  head.className = 'hero-skill-head';
  const iconWrap = element('span', head);
  iconWrap.className = 'hero-skill-icon';
  const icon = element('img', iconWrap);
  setSkillIcon(icon, sheet.kit, battleIconIndex(sheet.kit, skill.slot, shieldMode));
  element('span', iconWrap, slotLetters[skill.slot]).className = 'hero-skill-key';

  const titleWrap = element('div', head);
  titleWrap.className = 'hero-skill-title';
  element('strong', titleWrap, kitSkillName(sheet.kit, skill.slot, shieldMode));
  const schoolBadge = element(
    'span',
    titleWrap,
    t(
      'heroStats',
      skill.school === 'magic'
        ? 'schoolMagic'
        : skill.school === 'physical'
          ? 'schoolPhysical'
          : 'schoolNone',
    ),
  );
  schoolBadge.className = 'hero-skill-school';
  schoolBadge.dataset.school = skill.school;

  // Damage block (raw vs chosen target defense grade)
  if (skill.hitCount > 0) {
    const damageGrid = element('div', card);
    damageGrid.className = 'hero-skill-damage';
    const rawRow = element('div', damageGrid);
    element('span', rawRow, t('heroStats', 'noArmor'));
    element(
      'strong',
      rawRow,
      formatHitSequence(skill.rawHits, (n) => fmt1.format(n)),
    );
    const mitRow = element('div', damageGrid);
    element('span', mitRow, t('heroStats', 'vsGrade', { grade: targetGrade }));
    element(
      'strong',
      mitRow,
      formatHitSequence(skill.mitigatedHits, (n) => fmt1.format(n)),
    );
  }

  // Timing & geometry metrics
  const metrics = element('dl', card);
  metrics.className = 'hero-skill-metrics';

  const cdList = skill.cooldownSecondsByRank.map((s) => fmt2.format(s)).join(' / ');
  const baseRankCd =
    skill.cooldownSecondsByRank[
      Math.min(skill.activeRank - 1, skill.cooldownSecondsByRank.length - 1)
    ] ?? 0;
  const cdChanged = Math.abs(skill.activeCooldownSeconds - baseRankCd) > 1e-4;
  if (skill.cooldownSecondsByRank.some((s) => s > 0) || skill.activeCooldownSeconds > 0) {
    const cdCell = element('div', metrics);
    element('dt', cdCell, t('heroStats', 'cooldownByRank'));
    const cdText = cdChanged
      ? `${t('heroStats', 'secondsShort', { value: cdList })} → ${t('heroStats', 'secondsShort', { value: fmt2.format(skill.activeCooldownSeconds) })}`
      : t('heroStats', 'secondsShort', { value: cdList });
    const dd = element('dd', cdCell, cdText);
    if (cdChanged) dd.classList.add('hero-stat-changed');
  }
  if (skill.rangeMetres > 0) {
    const cell = element('div', metrics);
    element('dt', cell, t('heroStats', 'range'));
    element('dd', cell, t('heroStats', 'metresShort', { value: fmt1.format(skill.rangeMetres) }));
  }
  if (skill.radiusMetres > 0) {
    const cell = element('div', metrics);
    element('dt', cell, t('heroStats', 'radius'));
    element('dd', cell, t('heroStats', 'metresShort', { value: fmt1.format(skill.radiusMetres) }));
  }
  if (skill.windupSeconds > 0) {
    const cell = element('div', metrics);
    element('dt', cell, t('heroStats', 'windup'));
    element(
      'dd',
      cell,
      t('heroStats', 'secondsShort', { value: fmt2.format(skill.windupSeconds) }),
    );
  }
  if (skill.durationSeconds !== undefined && skill.durationSeconds > 0) {
    const cell = element('div', metrics);
    element('dt', cell, t('heroStats', 'duration'));
    element(
      'dd',
      cell,
      t('heroStats', 'secondsShort', { value: fmt2.format(skill.durationSeconds) }),
    );
  }

  const effectList = element('ul', card);
  effectList.className = 'hero-skill-effects';
  renderSkillEffects(effectList, skill, fmt1, fmt2, objectiveDamageLabel);
  if (!effectList.childElementCount) effectList.remove();
}

export function createHeroStatSheet(parent: HTMLElement, options: HeroStatSheetOptions = {}) {
  const root = element('section', parent);
  root.className = options.compact ? 'hero-stat-sheet hero-stat-sheet--compact' : 'hero-stat-sheet';
  root.setAttribute('aria-label', t('heroStats', 'statsHeading'));

  const coreGrid = element('dl', root);
  coreGrid.className = 'hero-stat-grid';

  const bonusWrap = element('div', root);
  bonusWrap.className = 'hero-stat-loadout';
  bonusWrap.hidden = true;
  element('small', bonusWrap, t('heroStats', 'loadoutApplied'));
  const bonusList = element('ul', bonusWrap);

  let expanded = !options.compact;
  let expandButton: HTMLButtonElement | undefined;
  if (options.compact) {
    expandButton = uiButton(t('heroStats', 'expandDetails'), {
      variant: 'compact',
      action: () => {
        expanded = !expanded;
        syncExpandButton();
        if (currentHero) void render(currentHero, currentInput);
      },
    });
    expandButton.classList.add('hero-stat-expand');
    root.append(expandButton);
  }

  const skillsSection = element('div', root);
  skillsSection.className = 'hero-stat-skills';
  skillsSection.hidden = !expanded;

  let targetGrade: DefenseGrade = options.initialTargetGrade ?? 3;
  let currentHero: HeroId | undefined;
  let currentInput: HeroStatSheetInput = {};
  let requestId = 0;

  function syncExpandButton() {
    if (!expandButton) return;
    expandButton.setAttribute('aria-expanded', String(expanded));
    expandButton.textContent = t('heroStats', expanded ? 'collapseDetails' : 'expandDetails');
    skillsSection.hidden = !expanded;
    root.classList.toggle('hero-stat-sheet--expanded', expanded);
  }
  syncExpandButton();

  function renderCore(sheet: HeroStatSheet) {
    const fmt1 = formatter(1);
    const fmt2 = formatter(2);
    coreGrid.replaceChildren();

    addStatCell(
      coreGrid,
      t('heroStats', 'maxHp'),
      formatStatDelta(sheet.hp, (v) => fmt1.format(v)),
      { grade: sheet.hp.grade, published: sheet.hp.published },
    );

    const basicDmg = formatStatDelta(sheet.basicAttack, (v) => fmt1.format(v));
    const basicDps = formatStatDelta(sheet.basicDps, (v) => fmt1.format(v));
    addStatCell(coreGrid, t('heroStats', 'basicAttack'), basicDmg, {
      grade: sheet.basicAttack.grade,
      published: sheet.basicAttack.published,
      subtext: `${t('heroStats', 'basicDps')} ${basicDps.text}`,
    });

    const interval = formatStatDelta(sheet.attackIntervalSeconds, (v) =>
      t('heroStats', 'secondsShort', { value: fmt2.format(v) }),
    );
    const aps = formatStatDelta(sheet.attacksPerSecond, (v) =>
      t('heroStats', 'perSecond', { value: fmt2.format(v) }),
    );
    addStatCell(coreGrid, t('heroStats', 'attacksPerSecond'), aps, {
      grade: sheet.attacksPerSecond.grade,
      published: sheet.attacksPerSecond.published,
      subtext: `${t('heroStats', 'attackInterval')} ${interval.text}`,
    });

    addStatCell(
      coreGrid,
      t('heroStats', 'basicRange'),
      formatStatDelta(sheet.basicRange, (v) =>
        t('heroStats', 'metresShort', { value: fmt1.format(v) }),
      ),
      { grade: sheet.basicRange.grade, published: sheet.basicRange.published },
    );

    addStatCell(
      coreGrid,
      t('heroStats', 'magicPower'),
      formatStatDelta(sheet.power, (v) => fmt1.format(v)),
    );

    addStatCell(
      coreGrid,
      t('heroStats', 'armor'),
      formatStatDelta(sheet.armor, (v) =>
        t('heroStats', 'percentValue', { value: fmt1.format(v) }),
      ),
      {
        grade: sheet.armor.grade,
        published: sheet.armor.published,
        subtext: sheet.armor.bonusPoints
          ? `${t('ui', 'statArmor')} +${fmt1.format(sheet.armor.bonusPoints)}`
          : undefined,
      },
    );

    addStatCell(
      coreGrid,
      t('heroStats', 'magicResist'),
      formatStatDelta(sheet.magicResist, (v) =>
        t('heroStats', 'percentValue', { value: fmt1.format(v) }),
      ),
      {
        grade: sheet.magicResist.grade,
        published: sheet.magicResist.published,
        subtext: sheet.magicResist.bonusPoints
          ? `${t('ui', 'statResist')} +${fmt1.format(sheet.magicResist.bonusPoints)}`
          : undefined,
      },
    );

    const rage = sheet.rage;
    const ragePrimary =
      rage.baseDamageToFull === null
        ? { text: t('heroStats', 'noRageStance'), changed: false }
        : rage.changed && rage.effectiveDamageToFull !== null
          ? {
              text: t('heroStats', 'deltaArrow', {
                base: t('heroStats', 'rageDamageValue', { hp: fmt1.format(rage.baseDamageToFull) }),
                current: t('heroStats', 'rageDamageValue', {
                  hp: fmt1.format(rage.effectiveDamageToFull),
                }),
              }),
              changed: true,
            }
          : {
              text: t('heroStats', 'rageDamageValue', { hp: fmt1.format(rage.baseDamageToFull) }),
              changed: false,
            };
    addStatCell(coreGrid, t('heroStats', 'rageNeeded'), ragePrimary, {
      subtext:
        rage.bonusPercent > 0
          ? t('heroStats', 'rageBonusNote', { percent: fmt1.format(rage.bonusPercent) })
          : undefined,
    });

    const regen = sheet.regeneration;
    const regenPct = formatStatDelta(regen.percentPerSecond, (v) =>
      t('heroStats', 'perSecond', {
        value: t('heroStats', 'percentValue', { value: fmt2.format(v) }),
      }),
    );
    const regenHp = formatStatDelta(regen.hpPerSecond, (v) =>
      t('heroStats', 'perSecond', { value: fmt2.format(v) }),
    );
    const restingNote = t('heroStats', 'restingRegen', {
      seconds: regen.restAfterSeconds,
      mult: regen.restMultiplier,
      percent: fmt2.format(regen.restingPercentPerSecond.current),
      hp: fmt2.format(regen.restingHpPerSecond.current),
    });
    const auraNote = regen.aura
      ? ' · ' +
        t('heroStats', 'regenAura', {
          radius: fmt1.format(regen.aura.radius),
          percent: fmt1.format(regen.aura.share * 100),
        })
      : '';
    addStatCell(
      coreGrid,
      t('heroStats', 'hpRegen'),
      {
        text: `${regenPct.text} (${regenHp.text})`,
        changed: regenPct.changed || regenHp.changed,
      },
      {
        grade: regen.grade,
        published: regen.published,
        subtext: restingNote + auraNote,
        wide: true,
      },
    );

    const mobilityParts: string[] = [];
    if (sheet.mobility.moveSpeedBonusPercent)
      mobilityParts.push(
        t('heroStats', 'moveSpeedBonus', {
          percent: fmt2.format(sheet.mobility.moveSpeedBonusPercent),
        }),
      );
    if (sheet.mobility.doubleJump) mobilityParts.push(t('heroStats', 'doubleJump'));
    if (sheet.mobility.jet)
      mobilityParts.push(
        t('heroStats', 'jetEngine', {
          ceiling: fmt1.format(sheet.mobility.jet.ceilingMetres),
          lift: fmt1.format(sheet.mobility.jet.liftMetresPerSecond),
        }),
      );
    if (mobilityParts.length) {
      addStatCell(coreGrid, t('heroStats', 'mobility'), {
        text: mobilityParts.join(' · '),
        changed: sheet.mobility.moveSpeedBonusPercent !== 0,
      });
    }

    bonusList.replaceChildren();
    bonusWrap.hidden = !sheet.loadoutBonuses.length;
    for (const bonus of sheet.loadoutBonuses) {
      const [labelKey, valueText] = bonusText(bonus);
      element('li', bonusList, `${t('ui', labelKey)} ${valueText}`);
    }
  }

  function renderSkills(sheet: HeroStatSheet) {
    skillsSection.replaceChildren();
    const measured = sheet.skills;
    if (!measured) return;

    const fmt1 = formatter(1);
    const toolbar = element('div', skillsSection);
    toolbar.className = 'hero-skill-toolbar';
    element('h4', toolbar, t('heroStats', 'skillsHeading'));

    const gradeGroup = element('div', toolbar);
    gradeGroup.className = 'hero-defense-grades ui-actions';
    gradeGroup.setAttribute('role', 'group');
    gradeGroup.setAttribute('aria-label', t('heroStats', 'targetDefense'));
    element('span', gradeGroup, t('heroStats', 'targetDefense')).className = 'hero-defense-label';
    for (const grade of DEFENSE_GRADES) {
      const btn = uiButton(
        t('heroStats', 'defenseGradeOption', {
          grade,
          armor: fmt1.format(defenseGradeReduction[grade]),
          magic: fmt1.format(magicGradeReduction[grade]),
        }),
        {
          variant: 'compact',
          action: () => {
            if (targetGrade === grade) return;
            targetGrade = grade;
            if (currentHero) void render(currentHero, currentInput);
          },
        },
      );
      btn.setAttribute('aria-pressed', String(grade === targetGrade));
      gradeGroup.append(btn);
    }

    // Passive card
    const guide = officialGuides[sheet.kit];
    const passiveCard = element('article', skillsSection);
    passiveCard.className = 'hero-skill-card hero-skill-card--passive';
    const passiveHead = element('header', passiveCard);
    passiveHead.className = 'hero-skill-head';
    const passiveIconWrap = element('span', passiveHead);
    passiveIconWrap.className = 'hero-skill-icon';
    const passiveImg = element('img', passiveIconWrap);
    setSkillIcon(passiveImg, sheet.kit, 0);
    element('span', passiveIconWrap, 'P').className = 'hero-skill-key';
    const passiveTitle = element('div', passiveHead);
    passiveTitle.className = 'hero-skill-title';
    const passiveName =
      getLocale() === 'ko' && guide?.passive ? guide.passive : t('ui', 'passiveSlot');
    element('strong', passiveTitle, passiveName);
    const passiveBadge = element('span', passiveTitle, t('ui', 'passiveSlot'));
    passiveBadge.className = 'hero-skill-school';
    passiveBadge.dataset.school = 'none';
    const infoText = t('combat', `${sheet.kit}Info`, {}, '');
    if (infoText) element('p', passiveCard, infoText).className = 'hero-skill-passive-desc';

    const renderSkillList = (container: HTMLElement, list: readonly MeasuredSkill[]) => {
      const cards = element('div', container);
      cards.className = 'hero-skill-grid';
      for (const skill of list)
        renderSkillCard(cards, sheet, skill, targetGrade, options.objectiveDamageLabel);
    };

    if (measured.alternateSkills) {
      const rail = element('div', skillsSection);
      rail.className = 'hero-stance-tabs';
      const battlePanel = element('div', skillsSection);
      battlePanel.id = `hero-stance-battle-${sheet.hero}-${requestId}`;
      const shieldPanel = element('div', skillsSection);
      shieldPanel.id = `hero-stance-shield-${sheet.hero}-${requestId}`;
      shieldPanel.hidden = true;

      const battleBtn = document.createElement('button');
      battleBtn.type = 'button';
      battleBtn.id = `hero-stance-tab-battle-${sheet.hero}-${requestId}`;
      battleBtn.textContent = t('heroStats', 'modeBattle');
      const shieldBtn = document.createElement('button');
      shieldBtn.type = 'button';
      shieldBtn.id = `hero-stance-tab-shield-${sheet.hero}-${requestId}`;
      shieldBtn.textContent = t('heroStats', 'modeShield');
      rail.append(battleBtn, shieldBtn);

      renderSkillList(battlePanel, measured.skills);
      renderSkillList(shieldPanel, measured.alternateSkills);
      mountTabs(rail, [
        { control: battleBtn, panel: battlePanel },
        { control: shieldBtn, panel: shieldPanel },
      ]);
    } else {
      renderSkillList(skillsSection, measured.skills);
    }
  }

  async function render(hero: HeroId, input: HeroStatSheetInput = {}) {
    currentHero = hero;
    currentInput = input;
    const token = ++requestId;
    if (expanded) {
      skillsSection.hidden = false;
      if (!skillsSection.childElementCount) {
        element('p', skillsSection, t('heroStats', 'loadingSkills')).className =
          'hero-stat-loading';
      }
    }
    const sheet = await loadHeroStatSheet(hero, {
      modifiers: input.modifiers,
      loadout: input.loadout,
      targetGrade,
      includeSkills: expanded,
    });
    if (token !== requestId) return;
    renderCore(sheet);
    if (expanded) renderSkills(sheet);
  }

  return {
    element: root,
    show(hero: HeroId, input: HeroStatSheetInput = {}) {
      return render(hero, input);
    },
    setExpanded(next: boolean) {
      expanded = next;
      syncExpandButton();
      if (currentHero) void render(currentHero, currentInput);
    },
    get expanded() {
      return expanded;
    },
    get targetGrade() {
      return targetGrade;
    },
  };
}

/** Read-only modal dialog displaying a hero's full stat sheet (for scoreboards & inspection). */
export function createHeroStatDialog(
  parent: HTMLElement,
  options: Omit<HeroStatSheetOptions, 'compact'> = {},
) {
  const dialog = element('dialog', parent);
  dialog.className = 'ui-dialog hero-stat-dialog';
  const { heading } = dialogHeader(dialog, '', { autofocusClose: true });
  dialog.addEventListener('keydown', (event) => event.stopPropagation());
  const body = element('div', dialog);
  body.className = 'ui-dialog-body hero-stat-dialog-body';
  const sheet = createHeroStatSheet(body, { ...options, compact: false });
  return {
    dialog,
    open(hero: HeroId, title: string, input: HeroStatSheetInput = {}) {
      heading.textContent = title;
      void sheet.show(hero, input);
      if (!dialog.open) dialog.showModal();
    },
    close() {
      if (dialog.open) dialog.close();
    },
  };
}
