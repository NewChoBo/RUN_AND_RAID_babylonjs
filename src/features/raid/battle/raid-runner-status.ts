import { officialGuides } from '#content/raid/catalogs/official-guides.ts';
import { getLocale } from '#content/locales/locale.ts';
import { raidText as t } from '#content/locales/run-and-raid.ts';
import { uiText } from '#content/locales/ui.ts';
import { raidPawnConditions } from '#game/raid/combat/raid-pawn-feedback.ts';
import { heroKit } from '#game/raid/heroes/hero-id.ts';
import { RAID_HZ } from '#game/raid/raid-rules.ts';
import type { RaidRunner, RaidView } from '#game/raid/raid-view.ts';
import { element } from '../../../ui/elements.ts';
import { setSkillIcon } from '../characters/presentation/raid-skill-icon.ts';
import { healthMeter } from '../combat-feedback/raid-health-meter.ts';
import './raid-runner-status.css';

const seconds = (ticks: number) =>
  ticks > 0 ? t('effectSeconds', { seconds: Math.ceil(ticks / RAID_HZ) }) : '';

export function createRaidRunnerStatus(parent: HTMLElement) {
  const root = element('section', parent);
  root.className = 'raid-runner-status';
  root.setAttribute('aria-label', t('runnerEffects'));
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
    const label = getLocale() === 'ko' ? guide?.passive : uiText('passiveSlot');
    passive.hidden = !guide;
    if (guide && name.textContent !== label) {
      name.textContent = label ?? '';
      passive.setAttribute('aria-label', label ?? '');
    }
    if (guide) {
      setSkillIcon(icon, hero, 0);
      const description = t(`${hero}Info`);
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
      const s = raidPawnConditions(view, runner);
      const h = runner.heroView;
      show('debuff', s.stun, t('stun'), s.stun);
      show('debuff', !s.stun && s.stagger, t('stagger'), s.stagger);
      show('debuff', s.knockUp, t('knockedUp'), s.knockUp);
      if (s.slow) show('debuff', true, t('slow', { percent: s.slow.percent }), s.slow.ticks);
      show('debuff', s.silence, t('silence'), s.silence);
      show('debuff', s.taunt, t('taunted'), s.taunt);
      show('debuff', s.blind, t('blind'), s.blind);
      show('debuff', s.frostbite, t('frostbite'), s.frostbite);
      show('debuff', s.burn, t('burning'));
      show('debuff', s.poison, t('poisoned'));
      show(
        'buff',
        v.invulnerable,
        t('respawnInvulnerable'),
        (runner.respawnInvulnerableUntil ?? 0) - tick,
      );
      show(
        'buff',
        v.barrier,
        t('effectShield', { n: v.barrier }),
        (runner.barrier?.until ?? 0) - tick,
      );
      show('buff', v.reducedDamage, t('damageWard'), runner.shield);
      show('buff', v.guarding, t('guardActive'), (h.guardUntil ?? 0) - tick);
      show('buff', s.haste, t('haste'), s.haste);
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
      show('buff', immunity > 0, t('controlImmune'), immunity);
      const concealment = (h.concealedUntil ?? 0) - tick;
      show('buff', concealment > 0, t('concealed'), concealment);
      const phase = (h.phasedUntil ?? 0) - tick;
      show('buff', phase > 0, t('abyssField'), phase);
      const empowerment = (h.empoweredUntil ?? 0) - tick;
      show('buff', empowerment > 0, t('rildinFury'), empowerment);
      const iceBlades = (h.iceBladesUntil ?? 0) - tick;
      show('buff', iceBlades > 0, t('iceCounterActive'), iceBlades);
      const magneticField = (h.magneticFieldUntil ?? 0) - tick;
      show('buff', magneticField > 0, t('magnusBolt'), magneticField);
      const attackBoost = (h.attackBoostUntil ?? 0) - tick;
      show('buff', attackBoost > 0, t('magnusField'), attackBoost);
      if (h.comboPoints !== undefined)
        show('resource', true, t('shadowCombo', { count: h.comboPoints }));
      show('resource', !!h.poisonArmed, t('poisonArmed'));
      show('resource', h.firingStacks ?? 0, t('firingStacks', { count: h.firingStacks ?? 0 }));
      if (h.iceCrystals !== undefined)
        show('resource', true, t('iceCrystals', { count: h.iceCrystals }));
      if (h.shieldMode !== undefined)
        show('resource', true, t(h.shieldMode ? 'magnusFury' : 'magnusBattle'));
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
