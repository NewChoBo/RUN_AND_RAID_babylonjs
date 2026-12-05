import { officialGuides } from '#content/characters/catalogs/official-guides.ts';
import { getLocale, t } from '#content/locales/locale.ts';
import { pawnConditions } from '#game/combat/pawn-feedback.ts';
import { heroKit } from '#game/raid/heroes/hero-id.ts';
import { RAID_HZ } from '#game/raid/raid-rules.ts';
import type { RaidRunner, RaidView } from '#game/raid/raid-view.ts';
import { element } from '../../../ui/elements.ts';
import { setSkillIcon } from '../../combat/skill-icon.ts';
import { healthMeter } from '#presentation/combat/health-display.ts';
import { statEffectTotals } from '#game/combat/stat-effects.ts';
import './raid-runner-status.css';

const seconds = (ticks: number) =>
  ticks > 0 ? t('raid', 'effectSeconds', { seconds: Math.ceil(ticks / RAID_HZ) }) : '';

export function createRaidRunnerStatus(parent: HTMLElement) {
  const root = element('section', parent);
  root.className = 'raid-runner-status';
  root.setAttribute('aria-label', t('raid', 'runnerEffects'));
  root.hidden = true;
  const passive = element('div', root);
  passive.className = 'raid-passive';
  passive.setAttribute('role', 'group');
  const icon = element('img', passive);
  const name = element('strong', passive);
  const list = element('ul', root);
  let previous = '';

  return (view: RaidView, runner: RaidRunner) => {
    const hero = heroKit(runner.hero);
    const guide = officialGuides[hero];
    const label = getLocale() === 'ko' ? guide?.passive : t('ui', 'passiveSlot');
    passive.hidden = !guide;
    if (guide && name.textContent !== label) {
      name.textContent = label ?? '';
      passive.setAttribute('aria-label', label ?? '');
    }
    if (guide) {
      setSkillIcon(icon, hero, 0);
      const description = t('raid', `${hero}Info`);
      if (passive.getAttribute('aria-description') !== description)
        passive.setAttribute('aria-description', description);
    }

    const effects: [tone: 'buff' | 'debuff' | 'resource', label: string, remaining: string][] = [];
    function show(
      tone: (typeof effects)[number][0],
      active: boolean | number,
      label: string,
      ticks = 0,
    ) {
      if (active) effects.push([tone, label, seconds(ticks)]);
    }
    const { tick } = view;
    if (!runner.respawn && runner.hp > 0) {
      const v = healthMeter(runner, tick);
      const s = pawnConditions(view, runner);
      const h = runner.heroView;
      show('debuff', s.stun, t('raid', 'stun'), s.stun);
      show('debuff', !s.stun && s.stagger, t('raid', 'stagger'), s.stagger);
      show('debuff', s.knockUp, t('raid', 'knockedUp'), s.knockUp);
      if (s.slow)
        show('debuff', true, t('raid', 'slow', { percent: s.slow.percent }), s.slow.ticks);
      show('debuff', s.silence, t('raid', 'silence'), s.silence);
      show('debuff', s.taunt, t('raid', 'taunted'), s.taunt);
      show('debuff', s.blind, t('raid', 'blind'), s.blind);
      show('debuff', s.frostbite, t('raid', 'frostbite'), s.frostbite);
      show('debuff', s.burn, t('raid', 'burning'));
      show('debuff', s.poison, t('raid', 'poisoned'));
      // Buffs and debuffs on the runner's numbers, with the time of the one that lasts longest.
      const stats = statEffectTotals(runner, tick);
      const lasting = (picked: (value: number) => boolean, key: keyof typeof stats) => {
        let until = tick;
        for (const effect of runner.statEffects)
          if (effect.until > tick && picked(effect.stats[key] ?? 0))
            until = Math.max(until, effect.until);
        return until - tick;
      };
      const broken = (value: number) => value < 0;
      if (stats.armor < 0 && stats.armor === stats.magicResistance)
        show(
          'debuff',
          true,
          t('raid', 'defenseBroken', { points: -stats.armor }),
          lasting(broken, 'armor'),
        );
      else {
        show(
          'debuff',
          stats.armor < 0,
          t('raid', 'armorBroken', { points: -stats.armor }),
          lasting(broken, 'armor'),
        );
        show(
          'debuff',
          stats.magicResistance < 0,
          t('raid', 'resistanceBroken', { points: -stats.magicResistance }),
          lasting(broken, 'magicResistance'),
        );
      }
      show(
        'debuff',
        stats.damageTakenPercent > 0,
        t('raid', 'vulnerable', { percent: stats.damageTakenPercent }),
        lasting((value) => value > 0, 'damageTakenPercent'),
      );
      show(
        'buff',
        stats.damageDealtPercent > 0,
        t('raid', 'damageUp', { percent: stats.damageDealtPercent }),
        lasting((value) => value > 0, 'damageDealtPercent'),
      );
      show(
        'buff',
        v.invulnerable,
        t('raid', 'respawnInvulnerable'),
        (runner.respawnInvulnerableUntil ?? 0) - tick,
      );
      show(
        'buff',
        v.barrier,
        t('raid', 'effectShield', { n: v.barrier }),
        (runner.barrier?.until ?? 0) - tick,
      );
      show('buff', v.reducedDamage, t('raid', 'damageWard'), runner.shield);
      show('buff', v.guarding, t('raid', 'guardActive'), (h.guardUntil ?? 0) - tick);
      show('buff', s.haste, t('raid', 'haste'), s.haste);
      const dash = runner.dash;
      const guardedDash =
        dash && ((hero === 'drizz' && dash.skill === 3) || (h.shieldMode && dash.skill === 0))
          ? dash.ticks - dash.elapsed
          : 0;
      const immunity = Math.max(
        runner.controlGuardUntil - tick,
        runner.spinTicks,
        h.orbTicks ?? 0,
        h.controlImmunityTicks ?? 0,
        guardedDash,
      );
      show('buff', immunity > 0, t('raid', 'controlImmune'), immunity);
      const concealment = (h.concealedUntil ?? 0) - tick;
      show('buff', concealment > 0, t('raid', 'concealed'), concealment);
      const phase = (h.phasedUntil ?? 0) - tick;
      show('buff', phase > 0, t('raid', 'abyssField'), phase);
      const empowerment = (h.empoweredUntil ?? 0) - tick;
      show('buff', empowerment > 0, t('raid', 'rildinFury'), empowerment);
      const iceBlades = (h.iceBladesUntil ?? 0) - tick;
      show('buff', iceBlades > 0, t('raid', 'iceCounterActive'), iceBlades);
      const magneticField = (h.magneticFieldUntil ?? 0) - tick;
      show('buff', magneticField > 0, t('raid', 'magnusBolt'), magneticField);
      const attackBoost = (h.attackBoostUntil ?? 0) - tick;
      show('buff', attackBoost > 0, t('raid', 'magnusField'), attackBoost);
      if (h.comboPoints !== undefined)
        show('resource', true, t('raid', 'shadowCombo', { count: h.comboPoints }));
      show('resource', !!h.poisonArmed, t('raid', 'poisonArmed'));
      show(
        'resource',
        h.firingStacks ?? 0,
        t('raid', 'firingStacks', { count: h.firingStacks ?? 0 }),
      );
      if (h.iceCrystals !== undefined)
        show('resource', true, t('raid', 'iceCrystals', { count: h.iceCrystals }));
      if (h.shieldMode !== undefined)
        show('resource', true, t('raid', h.shieldMode ? 'magnusFury' : 'magnusBattle'));
    }
    root.hidden = !guide && !effects.length;
    list.hidden = !effects.length;
    const key = JSON.stringify(effects);
    if (key === previous) return;
    previous = key;
    list.replaceChildren();
    for (const [tone, text, time] of effects) {
      const chip = element('li', list);
      chip.dataset.tone = tone;
      element('span', chip, text);
      if (time) element('small', chip, time);
    }
  };
}
