import { officialGuides } from '#content/characters/catalogs/official-guides.ts';
import { getLocale, translate } from '#content/locales/locale.ts';
import { pawnConditions } from '#game/combat/pawn-feedback.ts';
import { heroKit } from '#game/raid/heroes/hero-id.ts';
import { RAID_HZ } from '#game/raid/raid-rules.ts';
import type { RaidRunner, RaidView } from '#game/raid/raid-view.ts';
import { element } from '../../../ui/elements.ts';
import { setSkillIcon } from '../../combat/skill-icon.ts';
import { healthMeter } from '../../../ui/combat-health-meter.ts';
import './raid-runner-status.css';

const seconds = (ticks: number) =>
  ticks > 0 ? translate('raid', 'effectSeconds', { seconds: Math.ceil(ticks / RAID_HZ) }) : '';

export function createRaidRunnerStatus(parent: HTMLElement) {
  const root = element('section', parent);
  root.className = 'raid-runner-status';
  root.setAttribute('aria-label', translate('raid', 'runnerEffects'));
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
    const label = getLocale() === 'ko' ? guide?.passive : translate('ui', 'passiveSlot');
    passive.hidden = !guide;
    if (guide && name.textContent !== label) {
      name.textContent = label ?? '';
      passive.setAttribute('aria-label', label ?? '');
    }
    if (guide) {
      setSkillIcon(icon, hero, 0);
      const description = translate('raid', `${hero}Info`);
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
      show('debuff', s.stun, translate('raid', 'stun'), s.stun);
      show('debuff', !s.stun && s.stagger, translate('raid', 'stagger'), s.stagger);
      show('debuff', s.knockUp, translate('raid', 'knockedUp'), s.knockUp);
      if (s.slow)
        show('debuff', true, translate('raid', 'slow', { percent: s.slow.percent }), s.slow.ticks);
      show('debuff', s.silence, translate('raid', 'silence'), s.silence);
      show('debuff', s.taunt, translate('raid', 'taunted'), s.taunt);
      show('debuff', s.blind, translate('raid', 'blind'), s.blind);
      show('debuff', s.frostbite, translate('raid', 'frostbite'), s.frostbite);
      show('debuff', s.burn, translate('raid', 'burning'));
      show('debuff', s.poison, translate('raid', 'poisoned'));
      show(
        'buff',
        v.invulnerable,
        translate('raid', 'respawnInvulnerable'),
        (runner.respawnInvulnerableUntil ?? 0) - tick,
      );
      show(
        'buff',
        v.barrier,
        translate('raid', 'effectShield', { n: v.barrier }),
        (runner.barrier?.until ?? 0) - tick,
      );
      show('buff', v.reducedDamage, translate('raid', 'damageWard'), runner.shield);
      show('buff', v.guarding, translate('raid', 'guardActive'), (h.guardUntil ?? 0) - tick);
      show('buff', s.haste, translate('raid', 'haste'), s.haste);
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
      show('buff', immunity > 0, translate('raid', 'controlImmune'), immunity);
      const concealment = (h.concealedUntil ?? 0) - tick;
      show('buff', concealment > 0, translate('raid', 'concealed'), concealment);
      const phase = (h.phasedUntil ?? 0) - tick;
      show('buff', phase > 0, translate('raid', 'abyssField'), phase);
      const empowerment = (h.empoweredUntil ?? 0) - tick;
      show('buff', empowerment > 0, translate('raid', 'rildinFury'), empowerment);
      const iceBlades = (h.iceBladesUntil ?? 0) - tick;
      show('buff', iceBlades > 0, translate('raid', 'iceCounterActive'), iceBlades);
      const magneticField = (h.magneticFieldUntil ?? 0) - tick;
      show('buff', magneticField > 0, translate('raid', 'magnusBolt'), magneticField);
      const attackBoost = (h.attackBoostUntil ?? 0) - tick;
      show('buff', attackBoost > 0, translate('raid', 'magnusField'), attackBoost);
      if (h.comboPoints !== undefined)
        show('resource', true, translate('raid', 'shadowCombo', { count: h.comboPoints }));
      show('resource', !!h.poisonArmed, translate('raid', 'poisonArmed'));
      show(
        'resource',
        h.firingStacks ?? 0,
        translate('raid', 'firingStacks', { count: h.firingStacks ?? 0 }),
      );
      if (h.iceCrystals !== undefined)
        show('resource', true, translate('raid', 'iceCrystals', { count: h.iceCrystals }));
      if (h.shieldMode !== undefined)
        show('resource', true, translate('raid', h.shieldMode ? 'magnusFury' : 'magnusBattle'));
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
