import { t } from '#content/locales/locale.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import {
  raidBossBonusPercent,
  RAID_HZ,
  ROUND_TICKS,
  WAGON_HP,
  type RaidView,
} from '#game/raid/raid-match.ts';
import { createKillCalloutTracker } from '#presentation/combat/hud/kill-callout.ts';
import { element } from '../../../ui/elements.ts';
import { uiIcon } from '../../../ui/icons.ts';
import { createKillCallout } from '../../../ui/kill-callout.ts';
import { addPickFace } from '../characters/presentation/raid-pick-face.ts';
import { createRaidBattleActivity } from './raid-battle-activity.ts';

import type { CombatantView, Team } from '#game/combat/combat-state.ts';
import { activeTeamCall } from '#game/raid/raid-view.ts';
export function matchClock(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
export function performanceReadings(fps: number | null, pingMs: number | null, online: boolean) {
  const reading = (value: number | null, suffix = '') =>
    value !== null && Number.isFinite(value) && value >= 0 ? Math.round(value) + suffix : '—';
  return { fps: reading(fps), ping: online ? reading(pingMs, ' ms') : null };
}
const counterLabels = {
  low: ['counterLow', 'counterLowZigzag'],
  pillar: ['counterPillar', 'counterPillarZigzag'],
} as const;
function counterMessage(hazard: RaidView['hazard']) {
  if (!hazard) return '';
  if (hazard.advancing && !hazard.zigzag)
    return t('raid', hazard.kind === 'pillar' ? 'counterPillarRush' : 'counterLowRush');
  switch (hazard.pattern) {
    case 'longitudinal':
      return t('raid', 'counterPillarLane');
    case 'crossing':
      return t('raid', 'counterPillarCrossing');
    case 'gate':
      return t('raid', 'counterPillarGap');
    case 'split':
      return t(
        'raid',
        hazard.kind === 'pillar' ? 'counterPillarGap' : counterLabels.low[hazard.zigzag ? 1 : 0],
      );
    default:
      return t('raid', counterLabels[hazard.kind][hazard.zigzag ? 1 : 0]);
  }
}
export function teamCallMessage(view: RaidView, team: Team) {
  const call = activeTeamCall(view, team);
  if (!call) return null;
  const text =
    'movement' in call
      ? t('raid', call.movement === 'advance' ? 'advanceRequest' : 'retreatRequest')
      : call.target === 'wagon'
        ? t('raid', 'wagonRequest')
        : t('raid', 'attackRequest', {
            target: t('combat', view.combatants[call.target]!.hero),
          });
  return {
    text,
    label: t('raid', 'teamMessageFrom', {
      name: t('combat', view.combatants[call.from]!.hero),
    }),
  };
}
export function createRaidScoreboard(root: HTMLElement) {
  const performance = element('div', root);
  performance.className = 'raid-performance';
  performance.hidden = true;
  performance.setAttribute('role', 'group');
  performance.setAttribute('aria-label', t('raid', 'matchPerformance'));
  const ping = element('span', performance, t('raid', 'networkPing') + ' ');
  ping.dataset.stat = 'ping';
  const pingValue = element('b', ping);
  const fps = element('span', performance, 'FPS ');
  fps.dataset.stat = 'fps';
  const fpsValue = element('b', fps);
  function showPerformance(fps: number | null, pingMs: number | null, online: boolean) {
    const readings = performanceReadings(fps, pingMs, online);
    if (fpsValue.textContent !== readings.fps) fpsValue.textContent = readings.fps;
    ping.hidden = readings.ping === null;
    if (readings.ping !== null && pingValue.textContent !== readings.ping)
      pingValue.textContent = readings.ping;
    performance.hidden = false;
  }

  const score = element('header', root);
  score.className = 'raid-score';
  function team(name: 'blue' | 'red') {
    const group = element('div', score);
    group.className = 'raid-team ' + name;
    const teamLabel = t('raid', name === 'blue' ? 'allies' : 'enemies');
    const caption = element('small', group);
    caption.dataset.peerLabel = t('raid', name === 'blue' ? 'enemies' : 'allies');
    element('span', caption, teamLabel);
    const value = element('strong', group);
    value.setAttribute('aria-hidden', 'true');
    const bar = element('progress', group);
    bar.max = WAGON_HP;
    bar.setAttribute('aria-label', teamLabel + ' · ' + t('raid', 'wagonHealth'));
    const details = element('div', group);
    details.className = 'raid-team-details';
    const kills = element('strong', details);
    kills.className = 'raid-kills';
    const bonus = element('span', details);
    bonus.className = 'raid-boss-bonus';
    bonus.setAttribute('role', 'group');
    const bonusLabel = element('small', bonus, 'BOSS');
    bonusLabel.append(document.createElement('br'), 'DMG');
    bonusLabel.setAttribute('aria-hidden', 'true');
    const bonusValue = element('strong', bonus, '00%');
    bonusValue.setAttribute('aria-hidden', 'true');
    return { details, value, bar, kills, bonus, bonusValue };
  }
  const blue = team('blue');
  const clock = element('time', score);
  clock.setAttribute('aria-label', t('raid', 'time'));
  const red = team('red');
  const personal = element('div', blue.details);
  personal.className = 'raid-personal-score';
  personal.setAttribute('role', 'group');
  const personalStats = (['kill', 'death', 'assist'] as const).map((icon) => {
    const stat = element('span', personal);
    stat.dataset.stat = icon;
    stat.setAttribute('aria-hidden', 'true');
    stat.append(uiIcon(icon));
    return { chip: stat, value: element('span', stat) };
  });
  const pulseTimers = new Map<HTMLElement, ReturnType<typeof setTimeout>>();
  function clearPulses() {
    for (const [chip, timer] of pulseTimers) {
      clearTimeout(timer);
      delete chip.dataset.pulse;
    }
    pulseTimers.clear();
  }
  function pulseStat(kind: 'kill' | 'assist') {
    if (score.hidden || root.hidden || root.hasAttribute('data-training')) return;
    const chip = personalStats[kind === 'kill' ? 0 : 2]!.chip;
    const activeTimer = pulseTimers.get(chip);
    if (activeTimer !== undefined) clearTimeout(activeTimer);
    delete chip.dataset.pulse;
    void chip.offsetWidth;
    chip.dataset.pulse = kind;
    pulseTimers.set(
      chip,
      setTimeout(() => {
        delete chip.dataset.pulse;
        pulseTimers.delete(chip);
      }, 650),
    );
  }
  const updateBattleActivity = createRaidBattleActivity(root);
  const announcements = element('div', score);
  announcements.className = 'raid-announcements';
  const callout = element('output', announcements);
  callout.className = 'raid-callout';
  callout.hidden = true;
  const warning = element('output', announcements);
  warning.className = 'raid-counter';
  warning.hidden = true;
  const hint = element('output', announcements);
  hint.className = 'raid-hint';
  hint.hidden = true;
  const killCallout = createKillCallout<HeroId>(announcements, {
    renderPortrait: addPickFace,
    announcementRoot: root,
  });
  const calloutTracker = createKillCalloutTracker();
  function updateCallout(view: RaidView, runner: CombatantView, elapsedTicks = 0) {
    const step = calloutTracker.update(view, runner.slot, elapsedTicks);
    if (step.pulseKill) pulseStat('kill');
    if (step.pulseAssist) pulseStat('assist');
    const active = step.active;
    if (!active) {
      killCallout.show(null);
      return;
    }
    const victimHero = view.combatants[active.victim]?.hero;
    if (!victimHero) {
      killCallout.show(null);
      return;
    }
    killCallout.show({
      id: active.id,
      kind: active.kind,
      streak: active.streak,
      victim: victimHero,
      victimName: t('combat', victimHero),
      leaving: active.leaving,
      announce: step.triggered?.id === active.id,
    });
  }
  function updateActivity(view: RaidView, runner: CombatantView, elapsedTicks = 0) {
    updateBattleActivity(view, runner, elapsedTicks);
    updateCallout(view, runner, elapsedTicks);
  }
  function resetCallouts() {
    calloutTracker.reset();
    killCallout.clear();
    clearPulses();
  }
  function skipCallouts(view: RaidView, slot: number) {
    calloutTracker.skipPast(view, slot);
    killCallout.clear();
    clearPulses();
  }
  function update(view: RaidView, runner: CombatantView) {
    updateActivity(view, runner);
    const message = teamCallMessage(view, runner.team);
    const text = message?.text ?? '';
    const label = message?.label ?? null;
    if (callout.textContent !== text) callout.textContent = text;
    if (callout.ariaLabel !== label) callout.ariaLabel = label;
    callout.hidden = !message;
    const counterText = counterMessage(view.hazard);
    if (warning.textContent !== counterText) warning.textContent = counterText;
    warning.hidden = !counterText || !!view.result;
    const seconds = Math.ceil((ROUND_TICKS - view.tick) / RAID_HZ);
    clock.textContent = matchClock(seconds);
    const stats = [runner.kills, runner.deaths, runner.assists];
    personalStats.forEach(({ value }, i) => {
      const count = String(stats[i]);
      if (value.textContent !== count) value.textContent = count;
    });
    personal.setAttribute('aria-label', t('combat', 'kda') + ' ' + stats.join(' / '));
    [blue, red].forEach((side, i) => {
      const teamId = i ^ runner.team;
      const dmg = Math.min(WAGON_HP, view.damage[teamId]!);
      side.bar.value = WAGON_HP - dmg;
      const remaining = Math.ceil((side.bar.value / WAGON_HP) * 100) + '%';
      side.value.textContent = remaining;
      side.bar.setAttribute('aria-valuetext', remaining);
      const kills = view.combatants.reduce((sum, r) => sum + (r.team === teamId ? r.kills : 0), 0);
      side.kills.textContent = String(kills);
      side.kills.setAttribute('aria-label', t('raid', 'teamKills', { count: kills }));
      const percent = raidBossBonusPercent(view.combatants, teamId);
      side.bonus.toggleAttribute('data-active', percent > 0);
      // Reserve the same width when the bonus is hidden so KDA stays in place.
      const bonus = String(percent).padStart(2, '0') + '%';
      if (side.bonusValue.textContent !== bonus) {
        side.bonusValue.textContent = bonus;
        side.bonus.setAttribute('aria-label', t('raid', 'bossBonus', { percent }));
      }
    });
  }
  return {
    update,
    updateActivity,
    resetCallouts,
    skipCallouts,
    hint,
    showPerformance,
    hidePerformance: () => {
      performance.hidden = true;
    },
  };
}
