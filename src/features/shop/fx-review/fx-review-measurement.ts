import { fromLegacyHealth } from '#game/combat/health-units.ts';
import { pawnConditions } from '#game/combat/pawn-feedback.ts';
import { loadHeroes, heroBasicReach, heroSkill } from '#game/heroes/hero-catalog.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { RAID_FRONT_Z } from '#game/raid/movement/runner-motion.ts';
import { RaidMatch } from '#game/raid/raid-match.ts';
import type { HealthChange, CombatantView, Skill } from '#game/combat/combat-state.ts';
import { usesSteering } from '#game/combat/skills/skill-input.ts';
import { officialGuides } from '#content/characters/catalogs/official-guides.ts';
import { fxMeasurementCase } from './fx-review-cases.ts';
import type { FxAreaCase } from './fx-review-criteria.ts';

const slots = [0, 1, 2, 3, 'basic'] as const;
const targetSlot = 2;
const observerSlot = 3;

export async function readFxAimKinds(hero: HeroId, shield: boolean) {
  await loadHeroes([hero]);
  return ([0, 1, 2, 3] as const).map((skill) => {
    const rule = heroSkill(hero, skill);
    if (rule.kind === 'target') {
      if (rule.allowAlly === 'includingSelf') return '아군·자신·적 지정';
      return rule.allowAlly ? '아군·적 지정' : '적 지정';
    }
    if (rule.kind === 'ward') return '아군·자신 지정';
    // A hero with a shield mode steers its casts only while the mode is on.
    if (usesSteering(rule) && (!officialGuides[hero]?.shieldMode || shield))
      return '즉발 · 이동 방향 연동';
    if (rule.kind === 'direction') return '방향 조준';
    if (rule.kind === 'field' || rule.kind === 'leap') return '지점 지정';
    const { aimLabel } = fxMeasurementCase(hero, skill);
    if (aimLabel) return aimLabel;
    return rule.requiresJump ? '즉발 · 점프 중' : '즉발';
  });
}

export async function measureFxArea(
  { hero, skill, center, offsets }: FxAreaCase,
  distance: number,
) {
  const lineup = [hero, 'theresa', 'flare', 'jade'] as const;
  await loadHeroes(lineup);
  return offsets.map((offset) => {
    const match = new RaidMatch(lineup);
    const caster = match.combatants[0]!;
    const primary = match.combatants[targetSlot]!;
    const probe = match.combatants[observerSlot]!;
    for (const runner of match.combatants) Object.assign(runner, { basic: 10000 });
    const startZ = Math.min(-5, RAID_FRONT_Z - distance - 2);
    Object.assign(caster, { x: 0, z: startZ });
    Object.assign(match.combatants[1]!, { x: -5, z: startZ });
    Object.assign(primary, { x: 0, z: startZ + distance });
    Object.assign(probe, { x: offset, z: center === 'caster' ? startZ : primary.z });

    const { range, radius } = match.skillRange(0, skill);
    const rule = heroSkill(hero, skill);
    const aim =
      rule.kind === 'direction'
        ? { dx: 0, dz: 1 }
        : rule.kind === 'target'
          ? targetSlot
          : undefined;
    const accepted = match.cast(0, skill, aim);
    let impactDistance: number | undefined = center === 'caster' && accepted ? offset : undefined;
    let primaryDamage = 0;
    let probeDamage = 0;
    if (accepted) {
      for (let elapsed = 0; elapsed <= 6 * match.tickRate; elapsed++) {
        const changes = match.healthChanges.filter(
          (event) => event.skill === skill && event.from === 0 && event.amount < 0,
        );
        const hit = changes.find((event) => event.target === targetSlot);
        const sideHit = changes.find((event) => event.target === observerSlot);
        if (hit || (center === 'caster' && sideHit)) {
          primaryDamage = hit ? -hit.amount : 0;
          probeDamage = sideHit ? -sideHit.amount : 0;
          if (center === 'impact') {
            const projectile = match.endedProjectiles.find(
              (shot) => shot.caster === 0 && shot.skill === skill,
            );
            const impact = rule.kind === 'target' ? primary : projectile;
            if (impact) impactDistance = Math.hypot(probe.x - impact.x, probe.z - impact.z);
          }
          break;
        }
        match.step(observerSlot);
      }
    }
    return {
      offset,
      impactDistance,
      range: rule.kind === 'pulse' && !('range' in rule) ? 0 : range,
      radius,
      accepted,
      primaryDamage,
      probeDamage,
    };
  });
}

export async function measureFxSkills(hero: HeroId, shield: boolean, distance: number) {
  const lineup = [hero, 'theresa', 'flare', 'jade'] as const;
  await loadHeroes(lineup);
  return slots.map((skill) => {
    const match = new RaidMatch(lineup, undefined, [], {
      [targetSlot]: { hp: fromLegacyHealth(10_000) },
    });
    const player = match.combatants[0]!;
    const target = match.combatants[targetSlot]!;
    for (const runner of match.combatants) Object.assign(runner, { basic: 10000 });
    Object.assign(player, { rage: 100 });

    const step = (ticks: number) => {
      for (let i = 0; i < ticks; i++) match.step(observerSlot);
    };
    const cast = (slot: number, key: Skill, victim: number) => {
      const rule = heroSkill(match.combatants[slot]!.hero, key);
      const point = match.combatants[victim]!;
      if (rule.kind === 'target') return match.cast(slot, key, victim);
      if (rule.kind === 'ward') return match.cast(slot, key, slot);
      if (rule.kind === 'field' || rule.kind === 'leap')
        return match.cast(slot, key, { x: point.x, z: point.z });
      if (rule.kind === 'direction' && !usesSteering(rule))
        return match.cast(slot, key, { dx: 0, dz: slot === 0 ? 1 : -1 });
      return match.cast(slot, key);
    };

    let setup = '';
    if (shield) {
      cast(0, 3, targetSlot);
      step(player.cooldowns[3]!);
    }
    const startZ = Math.min(-5, RAID_FRONT_Z - distance - 2);
    Object.assign(player, { x: 0, z: startZ });
    Object.assign(match.combatants[1]!, { x: -5, z: startZ });
    Object.assign(target, { x: 0, z: startZ + distance });
    Object.assign(match.combatants[observerSlot]!, { x: 5, z: target.z });
    const scenario = fxMeasurementCase(hero, skill);
    if (scenario.leadQTicks !== undefined) {
      if (cast(0, 0, targetSlot)) {
        step(scenario.leadQTicks);
        setup = 'Q 선행';
      }
    }
    if (skill !== 'basic' && heroSkill(hero, skill).requiresJump) {
      match.jump(0);
      step(3);
      setup = '점프 후 시전';
    }

    const { range, radius } =
      skill === 'basic'
        ? { range: heroBasicReach(player, match.tick), radius: 0 }
        : match.skillRange(0, skill);
    const rule = skill === 'basic' ? undefined : heroSkill(hero, skill);
    const initialTick = match.tick + Number(skill === 'basic');
    const hits = new Set<HealthChange>();
    const cues = new Map<number, { cue: number; release?: number; arrival?: number }>();
    const windows: { side: 'target' | 'caster'; effect: string; from: number; until?: number }[] =
      [];
    const active = new Map<string, (typeof windows)[number]>();

    function sampleConditions(side: 'target' | 'caster', runner: CombatantView) {
      const conditions = {
        ...pawnConditions(match, runner),
        barrier: !!runner.barrier || runner.shield,
        displacement: runner.displacement?.remaining,
      };
      const tick = match.tick - initialTick;
      for (const [effect, value] of Object.entries(conditions)) {
        const key = side + ':' + effect;
        const window = active.get(key);
        const present = typeof value === 'number' ? value > 0 : !!value;
        if (!window && present) {
          const opened = { side, effect, from: tick };
          active.set(key, opened);
          windows.push(opened);
        } else if (window && !present) {
          window.until = tick;
          active.delete(key);
        }
      }
    }

    // Allow exactly one tick of automatic targeting for the basic attack.
    if (skill === 'basic') {
      Object.assign(player, { basic: 0 });
      match.step(0);
    }
    const accepted =
      skill === 'basic'
        ? match.actions.some((action) => action.slot === 0 && action.skill === skill)
        : cast(0, skill, targetSlot);
    const poisonOnBasic = !!scenario.onBasic;
    if (accepted) {
      if (poisonOnBasic) setup = '시전 후 평타 시도';
      for (let elapsed = 0; elapsed <= 6 * match.tickRate; elapsed++) {
        sampleConditions('caster', player);
        sampleConditions('target', target);
        for (const action of match.actions) {
          if (action.slot !== 0 || action.skill !== skill || action.tick < initialTick) continue;
          const event = cues.get(action.id) ?? { cue: action.tick - initialTick };
          const release = action.releaseTick ?? action.fieldImpactTick;
          if (
            release !== undefined &&
            release <= match.tick &&
            (action.cancelledAt === undefined || release < action.cancelledAt)
          )
            event.release = release - initialTick;
          if (action.motionImpact && action.motionImpact !== 'pending')
            event.arrival = action.motionImpact.tick - initialTick;
          cues.set(action.id, event);
        }
        for (const change of match.healthChanges)
          if (
            change.tick >= initialTick &&
            change.from === 0 &&
            change.skill === skill &&
            change.target === targetSlot &&
            (change.amount < 0 || change.absorbed)
          )
            hits.add(change);
        if (elapsed === 6 * match.tickRate) break;
        if (elapsed === 8 && scenario.provoked) {
          cast(targetSlot, 1, 0);
          setup = '적의 마법 공격으로 반격 유도';
        }
        if (poisonOnBasic && elapsed === 6) {
          Object.assign(player, { basic: 0 });
          match.step(0);
        } else {
          step(1);
        }
      }
    }
    const contacts = [...hits];
    return {
      skill,
      range: rule?.kind === 'pulse' && !('range' in rule) ? 0 : range,
      radius,
      setup,
      accepted,
      hits: hits.size,
      hpDamage: contacts.reduce((sum, hit) => sum - hit.amount, 0),
      rawDamage: contacts.reduce(
        (sum, hit) => sum + (hit.beforeDefense ?? -hit.amount + (hit.absorbed ?? 0)),
        0,
      ),
      timing: {
        tickRate: match.tickRate,
        rulesVersion: match.rulesVersion,
        cues: [...cues.values()],
        contacts: contacts.map((hit) => ({
          tick: hit.tick - initialTick,
          numberTick: (hit.displayTick ?? hit.tick) - initialTick,
          visual: hit.visual,
          hp: -hit.amount,
          absorbed: hit.absorbed ?? 0,
          beforeDefense: hit.beforeDefense,
          afterDefense: hit.afterDefense,
        })),
        conditions: windows,
      },
    };
  });
}
