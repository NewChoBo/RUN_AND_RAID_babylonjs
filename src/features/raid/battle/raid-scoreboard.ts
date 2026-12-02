import { translate } from '#content/locales/locale.ts';
import {
  raidBossBonusPercent,
  RAID_HZ,
  ROUND_TICKS,
  WAGON_HP,
  type RaidView,
} from '#game/raid/raid-match.ts';
import { element } from '../../../ui/elements.ts';
import { uiIcon } from '../../../ui/icons.ts';
import { createRaidBattleActivity } from './raid-battle-activity.ts';

import { activeTeamCall, type RaidRunner, type Team } from '#game/raid/raid-view.ts';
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
    return translate('raid', hazard.kind === 'pillar' ? 'counterPillarRush' : 'counterLowRush');
  switch (hazard.pattern) {
    case 'longitudinal':
      return translate('raid', 'counterPillarLane');
    case 'crossing':
      return translate('raid', 'counterPillarCrossing');
    case 'gate':
      return translate('raid', 'counterPillarGap');
    case 'split':
      return translate(
        'raid',
        hazard.kind === 'pillar' ? 'counterPillarGap' : counterLabels.low[hazard.zigzag ? 1 : 0],
      );
    default:
      return translate('raid', counterLabels[hazard.kind][hazard.zigzag ? 1 : 0]);
  }
}
export function teamCallMessage(view: RaidView, team: Team) {
  const call = activeTeamCall(view, team);
  if (!call) return null;
  const text =
    'movement' in call
      ? translate('raid', call.movement === 'advance' ? 'advanceRequest' : 'retreatRequest')
      : call.target === 'wagon'
        ? translate('raid', 'wagonRequest')
        : translate('raid', 'attackRequest', {
            target: translate('raid', view.runners[call.target]!.hero),
          });
  return {
    text,
    label: translate('raid', 'teamMessageFrom', {
      name: translate('raid', view.runners[call.from]!.hero),
    }),
  };
}
export function createRaidScoreboard(root: HTMLElement) {
  const performance = element('div', root);
  performance.className = 'raid-performance';
  performance.hidden = true;
  performance.setAttribute('role', 'group');
  performance.setAttribute('aria-label', translate('raid', 'matchPerformance'));
  const ping = element('span', performance, translate('raid', 'networkPing') + ' ');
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
    const teamLabel = translate('raid', name === 'blue' ? 'allies' : 'enemies');
    const caption = element('small', group);
    caption.dataset.peerLabel = translate('raid', name === 'blue' ? 'enemies' : 'allies');
    element('span', caption, teamLabel);
    const value = element('strong', group);
    value.setAttribute('aria-hidden', 'true');
    const bar = element('progress', group);
    bar.max = WAGON_HP;
    bar.setAttribute('aria-label', teamLabel + ' · ' + translate('raid', 'wagonHealth'));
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
  clock.setAttribute('aria-label', translate('raid', 'time'));
  const red = team('red');
  const personal = element('div', blue.details);
  personal.className = 'raid-personal-score';
  personal.setAttribute('role', 'group');
  const personalValues = (['kill', 'death', 'assist'] as const).map((icon) => {
    const stat = element('span', personal);
    stat.setAttribute('aria-hidden', 'true');
    stat.append(uiIcon(icon));
    return element('span', stat);
  });
  const updateActivity = createRaidBattleActivity(root);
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
  function update(view: RaidView, runner: RaidRunner) {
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
    personalValues.forEach((value, i) => {
      const count = String(stats[i]);
      if (value.textContent !== count) value.textContent = count;
    });
    personal.setAttribute('aria-label', translate('raid', 'kda') + ' ' + stats.join(' / '));
    [blue, red].forEach((side, i) => {
      const teamId = i ^ runner.team;
      const dmg = Math.min(WAGON_HP, view.damage[teamId]!);
      side.bar.value = WAGON_HP - dmg;
      const remaining = Math.ceil((side.bar.value / WAGON_HP) * 100) + '%';
      side.value.textContent = remaining;
      side.bar.setAttribute('aria-valuetext', remaining);
      const kills = view.runners.reduce((sum, r) => sum + (r.team === teamId ? r.kills : 0), 0);
      side.kills.textContent = String(kills);
      side.kills.setAttribute('aria-label', translate('raid', 'teamKills', { count: kills }));
      const percent = raidBossBonusPercent(view.runners, teamId);
      side.bonus.toggleAttribute('data-active', percent > 0);
      // Reserve the same width when the bonus is hidden so KDA stays in place.
      const bonus = String(percent).padStart(2, '0') + '%';
      if (side.bonusValue.textContent !== bonus) {
        side.bonusValue.textContent = bonus;
        side.bonus.setAttribute('aria-label', translate('raid', 'bossBonus', { percent }));
      }
    });
  }
  return {
    update,
    updateActivity,
    hint,
    showPerformance,
    hidePerformance: () => {
      performance.hidden = true;
    },
  };
}
