import { raidText as t } from '../content/locales/run-and-raid.ts';
import { RAID_HZ, RAID_PING_VISIBLE_TICKS, RAID_ROAD_WIDTH } from '../game/raid/raid-rules.ts';
import {
  activeTeamCall,
  type RaidPoint,
  type RaidRunner,
  type RaidView,
} from '../game/raid/raid-view.ts';
import { raidRunnerPositionAfter } from '../game/raid/runner-motion.ts';
import { wagonCenter, WAGON_BODY } from '../game/raid/wagon.ts';
import { element } from './elements.ts';

const width = 72;
const height = 90;
const margin = 9;

export function createRaidMinimap(parent: HTMLElement) {
  const map = element('canvas', parent);
  map.className = 'raid-minimap';
  map.width = width * 3;
  map.height = height * 3;
  map.setAttribute('role', 'img');
  map.setAttribute('aria-label', t('raidMinimap'));
  const ctx = map.getContext('2d')!;
  ctx.scale(3, 3);
  ctx.lineJoin = 'round';
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  return (view: RaidView, viewer: RaidRunner) => {
    const wagon = wagonCenter(view.tick);
    const runners = view.runners.map((r) =>
      r.team !== viewer.team && (r.heroView.concealedUntil ?? 0) > view.tick
        ? undefined
        : raidRunnerPositionAfter(r, 0),
    );
    const call = activeTeamCall(view, viewer.team);
    const front = wagon.z + WAGON_BODY.halfDepth;
    let rear = front - 1.5 * RAID_ROAD_WIDTH;
    for (const r of view.runners) {
      const point = runners[r.slot];
      if (point && (!r.respawn || (call && 'movement' in call && call.from === r.slot)))
        rear = Math.min(rear, point.z);
    }
    function project(point: RaidPoint) {
      return {
        x: width / 2 + point.x * ((width - 2 * margin) / RAID_ROAD_WIDTH),
        y: margin + ((front - point.z) / (front - rear)) * (height - 2 * margin),
      };
    }
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#a28b6433';
    ctx.fillRect(margin, 0, width - 2 * margin, height);
    ctx.fillStyle = '#baa77a7a';
    ctx.fillRect(margin - 1, 0, 1, height);
    ctx.fillRect(width - margin, 0, 1, height);
    ctx.fillStyle = '#ccb88e4d';
    for (let y = 4; y < height; y += 12) ctx.fillRect(width / 2 - 0.5, y, 1, 5);

    const cart = project(wagon);
    ctx.fillStyle = '#322319';
    ctx.fillRect(cart.x - 6, cart.y - 3, 12, 6);
    ctx.fillStyle = '#dec596';
    ctx.fillRect(cart.x - 4, cart.y - 4, 8, 8);

    for (const r of view.runners) {
      const point = runners[r.slot];
      if (r.respawn || !point) continue;
      const { x, y } = project(point);
      ctx.beginPath();
      if (r.team === viewer.team) {
        ctx.arc(x, y, 3, 0, 2 * Math.PI);
        ctx.fillStyle = r.slot === viewer.slot ? '#ffffff' : '#86e1f0';
      } else {
        ctx.moveTo(x, y - 4);
        ctx.lineTo(x + 3.5, y);
        ctx.lineTo(x, y + 4);
        ctx.lineTo(x - 3.5, y);
        ctx.closePath();
        ctx.fillStyle = '#ff826e';
      }
      ctx.fill();
      ctx.strokeStyle = '#231d19';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    const target = call && ('target' in call ? call.target : call.from);
    const point = target === 'wagon' ? wagon : target !== null && runners[target];
    if (!call || !point) {
      delete map.dataset.ping;
      return;
    }
    const focus = 'target' in call;
    const kind = focus ? 'focus' : call.movement;
    if (map.dataset.ping !== kind) map.dataset.ping = kind;
    const { x, y } = project(point);
    const age = (view.tick + RAID_PING_VISIBLE_TICKS - call.until) / RAID_HZ;
    const pulse = reducedMotion.matches ? 0 : Math.max(0, 1 - 2 * age);
    ctx.beginPath();
    if (focus) {
      ctx.arc(x, y, 6 + 3 * pulse, 0, 2 * Math.PI);
    } else {
      const dir = call.movement === 'advance' ? -1 : 1;
      const tip = Math.min(height - 3, Math.max(3, y + dir * (9 + 2 * pulse)));
      ctx.moveTo(x - 4, tip - dir * 4);
      ctx.lineTo(x, tip);
      ctx.lineTo(x + 4, tip - dir * 4);
    }
    ctx.strokeStyle = '#302310';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = '#ffda55';
    ctx.lineWidth = 2;
    ctx.stroke();
  };
}
