import { officialAmount, skillAmount, skillRank } from '../../combat/skill-amount.ts';
import { slow } from '../../combat/crowd-control.ts';
import {
  chainHopRadius,
  chainHops,
  dischargeHastePercent,
  dischargeRadius,
  lightningAffinity,
  novaRadius,
  stats,
  ultimateReach,
  chainHopTicks,
  ultimateGatherTicks,
  ultimateHeadings,
  ultimateSpreadTicks,
} from './tuning.ts';
import {
  defineHero,
  type CombatRead,
  type HeroCombat,
  type HeroEvents,
} from '../hero-definition.ts';
import { planarDistance as distance } from '../../../shared/math.ts';
import { authoredCombatHz, authoredTicksAtRate } from '../../session/tick-time.ts';
import { noAttack } from '../../combat/attack-rule.ts';
import type {
  CombatLink,
  CombatPoint,
  CombatTarget,
  DamageTarget,
  Skill,
} from '../../combat/combat-state.ts';

const carrier = (c: CombatRead) => c.ally(c.self.lastWard ?? c.self.slot) ?? c.self;
const point = ({ x, z }: CombatPoint) => ({ x, z });
const discharge = { kind: 'circle', radius: dischargeRadius } as const;
const nova = { kind: 'circle', radius: novaRadius } as const;
const novaHit = officialAmount(180, 0, 0.7);
const beamHit = officialAmount(180, 0, 0.6);
const chainHit = officialAmount([115, 130, 145, 160], 0, 0.7);

interface Chain {
  readonly skill: Skill;
  readonly visited: Set<CombatTarget>;
  current: CombatTarget;
  from: CombatPoint;
  hops: number;
  nextTick: number;
}
interface Beams {
  readonly skill: Skill;
  /** Who carries the column while it gathers: it stands on them, and the beams leave from there. */
  readonly carrier: number;
  origin: CombatPoint;
  readonly directions: readonly { dx: number; dz: number }[];
  readonly length: number;
  readonly power: number;
  /** Who each beam has hit, and who any beam has: a second beam hits for a third. */
  readonly struck: readonly Set<DamageTarget>[];
  readonly hit: Set<DamageTarget>;
  readonly startTick: number;
  /** How far the pillars had moved by the last tick, in metres. */
  reached: number;
}

/**
 * The body the chain leaps to next from `from`: one it has not struck before it, an enemy before
 * an ally, the nearer first. It leaves `current` behind.
 */
function nextLink(
  read: CombatRead,
  from: CombatPoint,
  current: CombatTarget,
  visited: ReadonlySet<CombatTarget>,
) {
  const candidates = [
    ...read
      .enemies(from, chainHopRadius)
      .map((id) => ({ id, enemy: true, pos: read.position(id, from)! })),
    ...read.allies(from, chainHopRadius).map((id) => ({ id, enemy: false, pos: read.ally(id)! })),
  ].filter((candidate) => candidate.id !== current);
  candidates.sort(
    (a, b) =>
      Number(visited.has(a.id)) - Number(visited.has(b.id)) ||
      Number(b.enemy) - Number(a.enemy) ||
      distance(from, a.pos) - distance(from, b.pos),
  );
  return candidates[0];
}

/** The links a chain cast now would leap along, if everyone stood still while it did. */
function chainLinks(read: CombatRead) {
  const start = carrier(read);
  const visited = new Set<CombatTarget>([start.slot]);
  const links: CombatLink[] = [];
  let current: CombatTarget = start.slot;
  let from = point(start);
  for (let hop = 0; hop < chainHops; hop++) {
    const next = nextLink(read, from, current, visited);
    if (!next) break;
    const to = point(next.pos);
    links.push({ from, to, ...(next.enemy && { strikes: true }) });
    visited.add(next.id);
    current = next.id;
    from = to;
  }
  return links;
}

/** Half the width of a beam's pillar: what it hits to either side of its line. */
const pillarHalfWidth = 0.6;

class Jade implements HeroEvents {
  readonly releaseSounds = {
    basic: 'spark',
    q: 'ward',
    w: 'spark',
    e: 'spark',
    r: 'spark',
  } as const;
  chain: Chain | null = null;
  beams: Beams | null = null;
  passiveStats(combat: HeroCombat) {
    return carrier(combat).slot === combat.self.slot ? lightningAffinity : undefined;
  }
  onBeforeHits(c: HeroCombat) {
    if (c.self.respawn) {
      this.chain = this.beams = null;
      return;
    }
    if (this.chain && c.tick() >= this.chain.nextTick) this.#hop(c, this.chain);
    if (this.beams) this.#grow(c, this.beams);
  }
  /** Leap from the last link to the nearest enemy not yet struck, or to an ally to carry on. */
  #hop(c: HeroCombat, chain: Chain) {
    const { current, visited } = chain;
    // The lightning rides the last link: it leaves from where that body is now.
    const link =
      (typeof current === 'number' ? c.ally(current) : undefined) ??
      c.position(current, chain.from);
    const from = link ? point(link) : chain.from;
    const next = nextLink(c, from, current, visited);
    if (!next) {
      this.chain = null;
      return;
    }
    const to = point(next.pos);
    c.record(chain.skill, to, 'ground', {
      lines: [{ from: point(from), to }],
      ...(chain.hops > 0 && { followUp: true }),
    });
    if (next.enemy)
      c.strike(next.id, { ...chainHit, powerScale: visited.has(next.id) ? 0.5 : 1 }, chain.skill);
    visited.add(next.id);
    chain.current = next.id;
    chain.from = to;
    chain.hops++;
    chain.nextTick = c.tick() + authoredTicksAtRate(chainHopTicks, c.tickRate);
    if (chain.hops >= chainHops) this.chain = null;
  }
  /** Hit what each beam's front has passed over since the last tick. */
  #grow(c: HeroCombat, beams: Beams) {
    const hold = authoredTicksAtRate(ultimateGatherTicks, c.tickRate);
    const spread = Math.max(1, authoredTicksAtRate(ultimateSpreadTicks, c.tickRate));
    const grown = c.tick() - beams.startTick - hold;
    if (grown <= 0) {
      // The column rides its carrier until it parts; a carrier knocked out leaves it standing.
      const carrier = c.ally(beams.carrier);
      if (carrier) beams.origin = point(carrier);
      // On its last tick together the pillars set off from here, and move out from the next.
      if (grown === 0)
        c.record(beams.skill, beams.origin, 'ground', {
          lines: this.#lines(beams),
          lineTicks: spread,
          followUp: true,
        });
      return;
    }
    const reach = (beams.length * Math.min(grown, spread)) / spread;
    // A beam is a pillar moving out along its line: it hits what it passes, not what steps onto
    // the line behind it.
    const behind = beams.reached - pillarHalfWidth;
    const { origin } = beams;
    for (const [index, direction] of beams.directions.entries()) {
      const struck = beams.struck[index]!;
      const pillar = { x: origin.x + direction.dx * reach, z: origin.z + direction.dz * reach };
      for (const id of c.damageTargetsAlong(origin, direction, reach, pillarHalfWidth)) {
        if (struck.has(id)) continue;
        const at = c.position(id, pillar);
        if (at && (at.x - origin.x) * direction.dx + (at.z - origin.z) * direction.dz < behind)
          continue;
        c.strike(
          id,
          { ...beamHit, powerScale: beams.power * (beams.hit.has(id) ? 0.35 : 1) },
          beams.skill,
        );
        struck.add(id);
        beams.hit.add(id);
      }
    }
    beams.reached = reach;
    if (grown >= spread) this.beams = null;
  }
  #lines({ origin, directions, length }: Beams) {
    return directions.map(({ dx, dz }) => ({
      from: origin,
      to: { x: origin.x + dx * length, z: origin.z + dz * length },
    }));
  }
  beginBeams(c: HeroCombat, beams: Beams) {
    this.beams = beams;
    // The column lands on the carrier and gathers there, moving with them, before it parts.
    c.record(beams.skill, beams.origin, 'ground', {
      lines: this.#lines(beams),
      lineTicks: authoredTicksAtRate(ultimateGatherTicks, c.tickRate),
      carriedBy: beams.carrier,
    });
  }
}

export const jade = defineHero('jade', {
  basicDelivery: { kind: 'homing', speed: 60 },
  stats,
  create: () => new Jade(),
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
      links: chainLinks,
      apply(c, cast, state) {
        const current = carrier(c).slot;
        const chain = {
          skill: cast.skill,
          visited: new Set<CombatTarget>([current]),
          current,
          from: point(cast.point),
          hops: 0,
          nextTick: c.tick(),
        };
        state.chain = chain;
        // The first link leaves at once and is the cast's own record.
        state.onBeforeHits(c);
      },
    },
    {
      kind: 'pulse',
      origin: carrier,
      attack: { kind: 'area', on: 'cast', area: nova, hit: novaHit },
      apply(c, cast, state) {
        const origin = point(cast.point),
          heading = c.facing(carrier(c).slot);
        // The beams grow with the nova: a wider or harder R reaches and hits as much further.
        const attack = c.skillRule(cast.skill).attack as { hit?: { powerScale: number } };
        const length = (ultimateReach * cast.radius) / nova.radius;
        const directions = ultimateHeadings.map((degrees) => {
          const angle = heading + (degrees * Math.PI) / 180;
          return { dx: Math.sin(angle), dz: Math.cos(angle) };
        });
        state.beginBeams(c, {
          skill: cast.skill,
          carrier: carrier(c).slot,
          origin,
          directions,
          length,
          power: attack.hit?.powerScale ?? 1,
          struck: directions.map(() => new Set<DamageTarget>()),
          hit: new Set<DamageTarget>(),
          startTick: c.tick(),
          reached: 0,
        });
      },
    },
  ],
});
