import { RAID_RUN_LIMIT_X } from '../raid-rules.ts';
import { fromLegacyHealth } from '../../combat/health-units.ts';
import { actionLocked } from '../../combat/crowd-control.ts';
import { attackWindupTicks, isProjectileAttack } from '../../combat/attack-rule.ts';
import { movementInput } from '../../combat/movement/movement-input.ts';
import { wagonCenter, wagonContact } from '../arena/wagon.ts';
import {
  RAID_COUNTERS,
  RAID_ELECTRIC_GRID,
  raidElectricColumnX,
  type RaidCounter,
  type RaidCounterCell,
} from '../arena/raid-boss.ts';
import {
  limitRaidPlacement,
  RAID_STRAFE_SPEED,
  raidLeapLanding,
  raidRunnerPositionAfter,
} from '../movement/runner-motion.ts';
import { canUseHeroSkill, heroSkill, heroSkillAimKind } from '../../heroes/hero-catalog.ts';
import { raidBotPolicy } from './raid-bot-catalog.ts';
import type { RaidBotPolicy } from './raid-bot-policy.ts';
import type { Skill, CombatPoint, CombatantView } from '../../combat/combat-state.ts';
import {
  RAID_HZ,
  RAID_LEAP_TICKS,
  raidBossBonusPercent,
  raidRoadTravel,
  WAGON_HP,
  type RaidMatch,
} from '../raid-match.ts';
import type { RaidOrder } from '../session/raid-command.ts';

const soloSlot = new Set([0]);
const steeringTicks = 8;
const steeringStride = (RAID_STRAFE_SPEED * steeringTicks) / RAID_HZ;

/**
 * The rival a bot fights instead of the wagon, if any: one that struck either bot of its team in
 * the last two seconds, a wounded one worth finishing, or any rival close by while the other team
 * is about to destroy the wagon. Both bots score rivals the same way, so they converge on one:
 * lower health and a closer fight first. A team that must score (trailing by a fifth of the
 * wagon, or holding the knockout bonus) only finishes or answers a rival on top of it.
 */
function duelTarget(view: RaidBotWorld, r: CombatantView, partner: CombatantView) {
  const urgent = view.damage[1 - r.team]! > WAGON_HP * 0.8;
  const mustScore =
    !urgent &&
    (view.damage[1 - r.team]! - view.damage[r.team]! > WAGON_HP * 0.2 ||
      raidBossBonusPercent(view.combatants, r.team) > 0);
  const struck = new Set<number>();
  for (const change of view.healthChanges)
    if (
      change.amount < 0 &&
      typeof change.from === 'number' &&
      (change.target === r.slot || change.target === partner.slot) &&
      view.tick - change.tick < duelMemory * view.tickRate
    )
      struck.add(change.from);
  // Each bot also takes its turn at skirmishing: eight seconds in every twenty-four for each
  // formation rank, so one of the pair presses the nearest rival two thirds of the time.
  const rank = r.slot % 2;
  const phase = Math.floor(view.tick / (8 * view.tickRate)) % 3;
  const skirmish = (phase === 1 && rank === 1) || (phase === 2 && rank === 0);
  let best: CombatantView | undefined;
  let bestScore = Infinity;
  for (const rival of view.combatants) {
    if (rival.team === r.team || !view.canTarget(r.slot, rival.slot)) continue;
    const distance = Math.hypot(rival.x - r.x, rival.z - r.z);
    const health = rival.hp / rival.stats.hp;
    // Answer a blow only in a trade the bot can win; a healthier rival is left to the wagon race.
    const attacking = struck.has(rival.slot) && health <= r.hp / r.stats.hp + duelEdge;
    const finishing = health < duelFinish && distance < duelChase;
    const engage = mustScore
      ? finishing || (attacking && distance < duelClose)
      : attacking || finishing || skirmish || (urgent && distance < duelChase);
    if (!engage) continue;
    // A skirmish presses whoever is nearest; a fight back or a finish goes to the weakest.
    const score =
      skirmish && !attacking && !finishing
        ? distance
        : health - (attacking ? 0.3 : 0) + distance / 30;
    if (score < bestScore) {
      best = rival;
      bestScore = score;
    }
  }
  return best;
}
/** Seconds a bot remembers who struck its team. */
const duelMemory = 2;
/** How much healthier than the bot, as a share of health, a rival it answers can be. */
const duelEdge = 0.1;
/** A rival this close is answered even by a team that must score, in metres. */
const duelClose = 5;
/** A rival under this share of health is chased this far, in metres. */
const duelFinish = 0.4;
const duelChase = 8;
/** How far behind its rival a fighting bot keeps, in metres. */
const duelBehind = 1.5;

function aimWithinRange(from: CombatPoint, to: CombatPoint, range: number): CombatPoint {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const gap = Math.hypot(dx, dz);
  if (gap <= range) return { x: to.x, z: to.z };
  return { x: from.x + dx * (range / gap), z: from.z + dz * (range / gap) };
}

// Consider the whole impact window: the road can carry an already live tile under the runner.
function approachingCell(counter: RaidCounter, r: CombatantView, goalX: number) {
  const { width, depth } = RAID_ELECTRIC_GRID;
  const activeTicks = counter.activeTicks ?? RAID_COUNTERS[counter.kind].active;
  for (const cell of counter.cells) {
    const begin = cell.phase === 'impact' ? 0 : cell.ticks;
    const end = begin + (cell.phase === 'impact' ? cell.ticks : activeTicks) - 1;
    const near = raidRunnerPositionAfter(r, begin).z - cell.z + raidRoadTravel(begin);
    const far = raidRunnerPositionAfter(r, end).z - cell.z + raidRoadTravel(end);
    if (Math.max(near, far) < -depth / 2 || Math.min(near, far) >= depth / 2) continue;
    // Keep a safe flank until the original formation position is clear as well.
    if (Math.min(r.x, goalX) < cell.x + width / 2 && Math.max(r.x, goalX) >= cell.x - width / 2) {
      // A long-lived ground row can already be lit while it is still too far away to jump.
      if (
        counter.kind === 'low' &&
        counter.activeTicks &&
        (near < -depth / 2 || near >= depth / 2)
      ) {
        for (let arrival = begin + 1; arrival <= end; arrival++) {
          const dz = raidRunnerPositionAfter(r, arrival).z - cell.z + raidRoadTravel(arrival);
          if (dz >= -depth / 2 && dz < depth / 2) return { cell, arrival };
        }
        continue;
      }
      return { cell, arrival: begin };
    }
  }
}

function pillarEscapeX(
  counter: RaidCounter,
  danger: RaidCounterCell,
  { x: runnerX }: CombatantView,
) {
  const runLimitX = RAID_RUN_LIMIT_X;
  // Two groups on the same line can leave a safe lane between them.
  const occupied = new Set<number>();
  let nearest = danger;
  const pathLeft = Math.min(runnerX, danger.x);
  const pathRight = Math.max(runnerX, danger.x);
  for (const cell of counter.cells) {
    if (cell.row !== danger.row || cell.phase !== danger.phase || cell.ticks !== danger.ticks)
      continue;
    occupied.add(cell.column);
    if (
      cell.x >= pathLeft &&
      cell.x <= pathRight &&
      Math.abs(cell.x - runnerX) < Math.abs(nearest.x - runnerX)
    )
      nearest = cell;
  }
  let first = nearest.column;
  let last = nearest.column;
  while (occupied.has(first - 1)) first--;
  while (occupied.has(last + 1)) last++;
  const margin = RAID_ELECTRIC_GRID.width / 2 + 0.65;
  const left = raidElectricColumnX(first) - margin;
  const right = raidElectricColumnX(last) + margin;
  return left < -runLimitX || (right <= runLimitX && right - runnerX < runnerX - left)
    ? right
    : left;
}

type RaidBotWorld = Pick<
  RaidMatch,
  | 'tickRate'
  | 'combatants'
  | 'damage'
  | 'tick'
  | 'healthChanges'
  | 'hazard'
  | 'calls'
  | 'canTarget'
  | 'canShield'
  | 'skillRange'
>;
export type RaidBotController = (view: RaidBotWorld) => void;

export function createRaidBotController(runner: CombatantView, send: RaidOrder): RaidBotController {
  const policy = raidBotPolicy(runner.hero);
  return (view) => driveRaidBot(view, runner, send, policy);
}

export function driveRaidBots(
  view: RaidBotWorld,
  send: RaidOrder,
  humanSlots: ReadonlySet<number> = soloSlot,
) {
  for (const runner of view.combatants)
    if (!humanSlots.has(runner.slot)) driveRaidBot(view, runner, send, raidBotPolicy(runner.hero));
}

/** Bots see the same positions, danger warning and target availability as a local player. */
function driveRaidBot(
  view: RaidBotWorld,
  r: CombatantView,
  send: RaidOrder,
  policy?: RaidBotPolicy,
) {
  // Mirror the two formation positions across teams. Both teams open on the objective.
  const rank = r.slot % 2;
  if (r.respawn || (view.tick + rank * 4) % steeringTicks !== 0) return;
  let nearest: CombatantView | undefined;
  let nearestDistance = Infinity;
  for (const other of view.combatants) {
    if (!view.canTarget(r.slot, other.slot)) continue;
    const distance = Math.hypot(other.x - r.x, other.z - r.z);
    if (distance < nearestDistance) {
      nearest = other;
      nearestDistance = distance;
    }
  }
  const partner = view.combatants.find((other) => other.team === r.team && other.slot !== r.slot)!;
  const call = view.calls[r.team];
  const target =
    call && 'target' in call && view.canTarget(r.slot, call.target)
      ? typeof call.target === 'number'
        ? view.combatants[call.target]
        : undefined
      : duelTarget(view, r, partner);
  // Keep the team's preferred lane while it faces the hull. Follow the near wheel when it passes.
  const formationX = (r.team === 0 ? -1 : 1) * (rank ? 1.8 : 0.65);
  const carriage = wagonCenter(view.tick);
  const goalX = target?.x ?? wagonContact({ x: formationX, z: r.z }, view.tick).x;
  let side = Math.abs(goalX - r.x) < 0.5 ? 0 : Math.sign(goalX - r.x);
  const counter = view.hazard;
  const threat = counter && approachingCell(counter, r, goalX);
  const danger = threat?.cell;
  const arrival = threat?.arrival ?? Infinity;
  if (counter?.kind === 'pillar' && danger) {
    const escapeX = pillarEscapeX(counter, danger, r);
    // A full steering step is wider than half a lane. Ease into the open flank.
    side = Math.max(-1, Math.min(1, (escapeX - r.x) / steeringStride));
  }
  // Ranged runners need their duel target in front of them to land a basic attack.
  const keepDistance = target && r.stats.reach >= 8 && target.z - r.z <= Math.abs(target.x - r.x);
  const movementCall = call && 'movement' in call ? call.movement : undefined;
  const retreat = movementCall
    ? movementCall === 'retreat'
    : !keepDistance && !target && partner.respawn > 0 && r.hp < fromLegacyHealth(40) && r.z > 0;
  // Basics strike the nearest thing, and the wagon is right ahead. To finish a wounded rival the
  // bot sits a step behind it, which makes it the nearer target even when it hugs the hull. An
  // answered blow is traded with skills from the bot's place at the wagon.
  const fallBack =
    target && target.hp < target.stats.hp * duelFinish
      ? Math.min(1, Math.max(0, (r.z - target.z + duelBehind) / 3))
      : 0;
  const brake = movementCall
    ? Number(retreat)
    : Math.max(fallBack, keepDistance ? 0.4 : 0, Number(retreat));
  send(r.slot, 'move', movementInput(side, brake, retreat));
  const evade = counter?.kind === 'low' && arrival <= 16;
  if (evade) send(r.slot, 'jump', r.jetFuel !== undefined ? true : undefined);
  else if (r.air?.thrust) send(r.slot, 'jump', false);
  // Space casts just over a second apart. Steering and hazard reactions still run every eight ticks.
  if (
    actionLocked(r) ||
    r.silenced ||
    r.spin ||
    view.tick < RAID_HZ ||
    (view.tick + rank * 20) % 32 !== 0
  )
    return;
  const point = target ?? wagonContact(r, view.tick);
  const openingSkill = heroSkill(r.hero, 0);
  const opener = openingSkill.kind;
  const needsHealing =
    opener === 'ward' &&
    (r.hp <= r.stats.hp - fromLegacyHealth(15) ||
      (partner.hp <= partner.stats.hp - fromLegacyHealth(15) &&
        view.canShield(r.slot, partner.slot)));
  const distance = Math.hypot(point.x - r.x, point.z - r.z);
  // The marker is a road tile. Lead the moving formation by the road travel during the jump.
  const leapTarget = target ?? wagonContact(r, view.tick + RAID_LEAP_TICKS);
  const leap = heroSkill(r.hero, 1);
  const leapRange = view.skillRange(r.slot, 1);
  const leapAim = aimWithinRange(
    r,
    {
      x: leapTarget.x,
      z: leapTarget.z + raidRoadTravel(RAID_LEAP_TICKS),
    },
    leapRange.range,
  );
  const landing = raidLeapLanding(leapAim, RAID_RUN_LIMIT_X);
  const landingGap = Math.hypot(leapTarget.x - landing.x, leapTarget.z - landing.z);
  const canLeap = leap.kind === 'leap' && !r.jumping && landingGap <= leapRange.radius;
  const pulse = view.skillRange(r.slot, 0);
  const needsEvasion = !!nearest && nearestDistance < 4 && (r.hp < r.stats.hp * 0.55 || !!danger);
  const inSlamRange = leap.kind !== 'leap' || distance <= r.stats.radius;
  const wounded = [r, partner]
    .filter(
      (ally) =>
        ally.hp <= ally.stats.hp - fromLegacyHealth(15) && view.canShield(r.slot, ally.slot),
    )
    .sort((a, b) => a.hp / a.stats.hp - b.hp / b.stats.hp)[0];
  const supportSkill =
    wounded &&
    ([1, 2] as const).find((slot) => {
      const rule = heroSkill(r.hero, slot);
      return (
        canUseHeroSkill(r, slot) &&
        rule.kind === 'target' &&
        (rule.allyEffect === 'heal' ||
          (rule.allyEffect === 'barrier' &&
            !wounded.barrier &&
            wounded.hp < wounded.stats.hp * 0.65))
      );
    });
  let skill: Skill;
  if (supportSkill !== undefined && wounded) {
    send(r.slot, 'cast', { skill: supportSkill, target: wounded.slot });
    return;
  }
  const ultimate = heroSkill(r.hero, 3).attack;
  const windup = isProjectileAttack(ultimate) && attackWindupTicks(ultimate, view.tickRate);
  const unsafeCharge = windup && (needsEvasion || arrival <= windup);
  const plan = policy?.({
    runner: r,
    partner,
    combatants: view.combatants,
    tick: view.tick,
    target,
    distance,
    nearest,
    nearestDistance,
    needsEvasion,
    openingRange: pulse,
    canShield: (ally) => view.canShield(r.slot, ally),
  });
  const eligible = (skill: Skill, fallback = true) => plan?.skills?.[skill]?.eligible ?? fallback;
  const ready = (skill: Skill) => eligible(skill) && canUseHeroSkill(r, skill);
  const preferred = plan?.prefer?.find(ready);
  if (!unsafeCharge && ready(3)) skill = 3;
  else if (canLeap && distance > r.stats.radius && ready(1)) skill = 1;
  else if (preferred !== undefined) skill = preferred;
  else if (
    eligible(0, opener === 'ward' ? needsHealing : distance <= pulse.range) &&
    canUseHeroSkill(r, 0)
  )
    skill = 0;
  else if ((leap.kind !== 'leap' || canLeap) && ready(1)) skill = 1;
  else if (
    eligible(2) &&
    inSlamRange &&
    (canUseHeroSkill(r, 2) || (heroSkill(r.hero, 2).requiresJump && !r.cooldowns[2]))
  )
    skill = 2;
  else return;
  const rule = heroSkill(r.hero, skill);
  if (rule.requiresJump && !r.jumping) send(r.slot, 'jump');
  const kind = heroSkillAimKind(r.hero, skill);
  const intent = plan?.skills?.[skill]?.aim;
  if (kind === 'leap') send(r.slot, 'cast', { skill, ...leapAim });
  else if (kind === 'field') {
    const { range, radius } = view.skillRange(r.slot, skill);
    const { attack } = rule;
    // Put a damaging field on the road the wagon will occupy at its first pulse.
    const lead =
      attack.kind === 'field' && attack.pulse?.effect.kind === 'damageEnemies'
        ? (attack.pulse.firstTicks ?? attack.pulse.intervalTicks)
        : 0;
    const ahead = raidRoadTravel(lead);
    const aim = target ?? {
      x: wagonCenter(view.tick + lead).x,
      z: carriage.z + (attack.kind === 'field' && attack.hit ? Math.min(ahead, radius) : ahead),
    };
    const point = aimWithinRange(r, aim, range);
    const placement =
      rule.kind === 'field' && rule.placement === 'walkable'
        ? limitRaidPlacement(point, 0, RAID_RUN_LIMIT_X)
        : point;
    send(r.slot, 'cast', { skill, ...placement });
  } else if (intent?.kind === 'away' && (kind === 'pulse' || kind === 'direction')) {
    const dx = r.x - intent.from.x;
    const dz = r.z - intent.from.z;
    if (kind === 'direction') send(r.slot, 'cast', { skill, dx: dx || (r.team ? 1 : -1), dz });
    else {
      const gap = Math.hypot(dx, dz) || 1;
      const brake = Math.max(0, -dz / gap);
      send(r.slot, 'move', movementInput(dx / gap, brake, true));
      send(r.slot, 'cast', { skill });
    }
  } else if (intent?.kind === 'toward' && kind === 'pulse') {
    const yaw = Math.atan2(point.x - r.x, point.z - r.z);
    send(r.slot, 'move', { side, brake, yaw, steeringStrength: 1 });
    send(r.slot, 'cast', { skill });
  } else if (kind === 'direction') {
    const attack = heroSkill(r.hero, skill).attack;
    let origin: CombatPoint = r,
      aim: CombatPoint = target ?? carriage;
    const charge = attack.kind === 'projectile' && attackWindupTicks(attack, view.tickRate);
    if (attack.kind === 'projectile' && charge) {
      origin = raidRunnerPositionAfter(r, charge);
      // The bot stops steering once it reaches its chosen lane during the draw.
      origin.x = Math.max(Math.min(goalX, r.x), Math.min(origin.x, Math.max(goalX, r.x)));
      const lead = charge + (distance / attack.flight.speed) * view.tickRate;
      aim = target ? raidRunnerPositionAfter(target, lead) : wagonCenter(view.tick + lead);
    }
    send(r.slot, 'cast', { skill, dx: aim.x - origin.x, dz: aim.z - origin.z });
  } else if (kind === 'ward') {
    const healPartner =
      view.canShield(r.slot, partner.slot) && partner.hp / partner.stats.hp < r.hp / r.stats.hp;
    send(r.slot, 'cast', {
      skill,
      ally: intent?.kind === 'ally' ? intent.slot : healPartner ? partner.slot : r.slot,
    });
  } else if (kind === 'pulse') send(r.slot, 'cast', { skill });
  else send(r.slot, 'cast', { skill, target: target?.slot ?? 'wagon' });
}
