import { officialAmount, skillAmount, skillRank } from '../../combat/skill-amount.ts';
import { slow } from '../../combat/crowd-control.ts';
import {
  chainHopRadius,
  dischargeHastePercent,
  dischargeRadius,
  lightningAffinity,
  novaRadius,
  stats,
  ultimateReach,
} from './tuning.ts';
import { defineHero, type CombatRead, type HeroEvents } from '../hero-definition.ts';
import { planarDistance as distance } from '../../../shared/math.ts';
import { authoredCombatHz } from '../../session/tick-time.ts';
import { noAttack } from '../../combat/attack-rule.ts';
import type { CombatPoint, CombatTarget, DamageTarget } from '../../combat/combat-state.ts';

const carrier = (c: CombatRead) => c.ally(c.self.lastWard ?? c.self.slot) ?? c.self;
const point = ({ x, z }: CombatPoint) => ({ x, z });
const discharge = { kind: 'circle', radius: dischargeRadius } as const;
const nova = { kind: 'circle', radius: novaRadius } as const;
const novaHit = officialAmount(180, 0, 0.7);
const beamHit = officialAmount(180, 0, 0.6);
const chainHit = officialAmount([115, 130, 145, 160], 0, 0.7);

const jadeEvents: HeroEvents = {
  releaseSounds: { basic: 'spark', q: 'ward', w: 'spark', e: 'spark', r: 'spark' },
  passiveStats(combat) {
    return carrier(combat).slot === combat.self.slot ? lightningAffinity : undefined;
  },
};
export const jade = defineHero('jade', {
  basicDelivery: { kind: 'homing', speed: 60 },
  stats,
  create: () => jadeEvents,
  skills: [
    {
      kind: 'ward',
      attack: noAttack,
      range: 15,
      apply(c, cast) {
        c.barrier(
          cast.target,
          skillAmount(c.self, cast.skill, officialAmount([140, 165, 190, 215], 0, 0.8)),
          75,
          cast.skill,
        );
        c.self.lastWard = cast.target;
        c.record(cast.skill, cast.point);
      },
    },
    {
      kind: 'pulse',
      origin: carrier,
      attack: {
        kind: 'area',
        on: 'cast',
        area: discharge,
        hit: {
          ...officialAmount([120, 150, 185, 210], 0, 0.7),
          control: [slow(authoredCombatHz, [20, 25, 30, 35])],
        },
      },
      apply(c, cast) {
        c.haste(
          carrier(c).slot,
          authoredCombatHz,
          dischargeHastePercent[skillRank(c.self.rageLoadout, 1) - 1]!,
        );
        c.record(cast.skill, cast.point, 'ground');
      },
    },
    {
      kind: 'pulse',
      origin: carrier,
      attack: noAttack,
      apply(c, cast) {
        let current: CombatTarget = carrier(c).slot;
        let from = cast.point;
        const visited = new Set<CombatTarget>([current]);
        const lines = [];
        for (let hop = 0; hop < 4; hop++) {
          const candidates = [
            ...c
              .enemies(from, chainHopRadius)
              .map((id) => ({ id, enemy: true, pos: c.position(id, from)! })),
            ...c.allies(from, chainHopRadius).map((id) => ({ id, enemy: false, pos: c.ally(id)! })),
          ].filter((candidate) => candidate.id !== current);
          candidates.sort(
            (a, b) =>
              Number(visited.has(a.id)) - Number(visited.has(b.id)) ||
              Number(b.enemy) - Number(a.enemy) ||
              distance(from, a.pos) - distance(from, b.pos),
          );
          const next = candidates[0];
          if (!next) break;
          lines.push({ from: point(from), to: point(next.pos) });
          if (next.enemy)
            c.strike(
              next.id,
              { ...chainHit, powerScale: visited.has(next.id) ? 0.5 : 1 },
              cast.skill,
            );
          visited.add(next.id);
          current = next.id;
          from = next.pos;
        }
        c.record(cast.skill, cast.point, 'ground', { lines });
      },
    },
    {
      kind: 'pulse',
      origin: carrier,
      attack: { kind: 'area', on: 'cast', area: nova, hit: novaHit },
      apply(c, cast) {
        const origin = cast.point,
          heading = c.facing(carrier(c).slot);
        // The beams grow with the nova: a wider or harder R reaches and hits as much further.
        const attack = c.skillRule(cast.skill).attack as { hit?: { powerScale: number } };
        const harder = attack.hit?.powerScale ?? 1;
        const length = (ultimateReach * cast.radius) / nova.radius,
          hitTargets = new Set<DamageTarget>(),
          lines = [];
        for (let i = 0; i < 5; i++) {
          const angle = heading + (i * 2 * Math.PI) / 5;
          const dx = Math.sin(angle),
            dz = Math.cos(angle);
          const to = { x: origin.x + dx * length, z: origin.z + dz * length };
          lines.push({ from: point(origin), to });
          for (const id of c.damageTargetsAlong(origin, { dx, dz }, length, 0.6)) {
            c.strike(
              id,
              { ...beamHit, powerScale: harder * (hitTargets.has(id) ? 0.35 : 1) },
              cast.skill,
            );
            hitTargets.add(id);
          }
        }
        c.record(cast.skill, origin, 'ground', { lines });
      },
    },
  ],
});
