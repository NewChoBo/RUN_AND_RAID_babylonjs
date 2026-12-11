import { championDamage } from '#content/combat/hero-defenses.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFENSE_GRADES, heroDefensePercent } from '../../../src/content/combat/hero-defenses.ts';
import { rageDamageToFull } from '../../../src/content/combat/hero-rage.ts';
import { heroRegeneration } from '../../../src/content/combat/regeneration.ts';
import { draftModifiers } from '../../../src/content/raid/draft/draft-loadout.ts';
import { ORIGINAL_HERO_IDS } from '../../../src/game/heroes/hero-id.ts';
import { RAID_HZ, RaidMatch } from '../../../src/game/raid/raid-match.ts';
import {
  buildHeroComparisonRows,
  buildHeroStatSheet,
  formatHitSequence,
  sortHeroComparison,
} from '../../../src/presentation/combat/hero-sheet.ts';
import { nextSortDirection } from '../../../src/ui/table.ts';
import {
  clearSkillMeasurementCache,
  measureHeroSkills,
} from '../../../src/presentation/combat/skill-measurement.ts';

test('stat sheet values equal live match combatant definitions for every original hero', () => {
  for (const hero of ORIGINAL_HERO_IDS) {
    const match = new RaidMatch([hero, 'rend']);
    const combatant = match.combatants[0];
    const sheet = buildHeroStatSheet(hero);

    assert.equal(sheet.hp.base, combatant.stats.hp, `${hero} HP`);
    assert.equal(sheet.hp.current, combatant.stats.hp, `${hero} current HP`);
    assert.equal(sheet.basicAttack.base, combatant.stats.basicAttack, `${hero} basicAttack`);
    assert.equal(sheet.power.base, combatant.stats.power, `${hero} power`);
    assert.equal(sheet.basicRange.base, combatant.stats.reach, `${hero} reach`);
    assert.equal(
      sheet.attackIntervalSeconds.base,
      combatant.stats.cooldown / RAID_HZ,
      `${hero} interval`,
    );
    assert.equal(
      sheet.attacksPerSecond.base,
      RAID_HZ / combatant.stats.cooldown,
      `${hero} attacks per second`,
    );
    assert.equal(
      sheet.basicDps.base,
      combatant.stats.basicAttack * (RAID_HZ / combatant.stats.cooldown),
      `${hero} basic DPS`,
    );
    assert.equal(sheet.armor.base, heroDefensePercent(hero, 'physical'), `${hero} armor percent`);
    assert.equal(
      sheet.magicResist.base,
      heroDefensePercent(hero, 'magic'),
      `${hero} magic resist percent`,
    );
    const regen = heroRegeneration(hero);
    assert.equal(
      sheet.regeneration.percentPerSecond.base,
      regen.percentPerSecond,
      `${hero} regen %/s`,
    );
    assert.equal(
      sheet.regeneration.restingPercentPerSecond.base,
      regen.percentPerSecond * regen.restMultiplier,
      `${hero} resting regen %/s`,
    );
    assert.equal(sheet.rage.baseDamageToFull, rageDamageToFull(hero), `${hero} rage threshold`);
  }
});

test('loadout modifiers and skin options match match combatant stats and report base -> current deltas', () => {
  const loadout = { gear: 'darkKnight', ranks: [4, 1, 1] };
  const modifiers = draftModifiers('hammer', loadout);
  const match = new RaidMatch(['hammer', 'rend'], undefined, [loadout]);
  const combatant = match.combatants[0];
  const sheet = buildHeroStatSheet('hammer', { modifiers, loadout, includeSkills: true });

  assert.equal(sheet.hp.current, combatant.stats.hp);
  assert.equal(sheet.hp.changed, true);
  assert.ok(sheet.hp.current > sheet.hp.base);
  assert.equal(sheet.basicAttack.current, combatant.stats.basicAttack);
  assert.equal(sheet.basicAttack.changed, true);
  assert.equal(sheet.regeneration.percentPerSecond.changed, true);
  assert.equal(sheet.skills.skills[0].activeRank, 4);
  assert.equal(sheet.skills.skills[0].activeCooldownSeconds, 5);

  const kaikenLoadout = { gear: 'kaikenSet' };
  const kaikenMods = draftModifiers('kaiken', kaikenLoadout);
  const kaikenMatch = new RaidMatch(['kaiken', 'rend'], undefined, [kaikenLoadout]);
  const kaikenSheet = buildHeroStatSheet('kaiken', {
    modifiers: kaikenMods,
    loadout: kaikenLoadout,
  });
  assert.equal(kaikenSheet.power.current, kaikenMatch.combatants[0].stats.power);
  assert.equal(kaikenSheet.armor.changed, true);
  assert.equal(kaikenSheet.magicResist.changed, true);
  assert.ok(kaikenSheet.loadoutBonuses.length >= 4);

  const swiftSheet = buildHeroStatSheet('swift', {
    loadout: { swiftRageBonus: true },
    modifiers: { ragePercent: 20 },
  });
  assert.equal(swiftSheet.rage.changed, true);
  assert.equal(swiftSheet.rage.bonusPercent, 20);
  assert.ok(swiftSheet.rage.effectiveDamageToFull < swiftSheet.rage.baseDamageToFull);
});

test('headless skill measurement matches direct simulation against a training dummy', () => {
  clearSkillMeasurementCache();

  // Direct RaidMatch training ground measurement for Hammer Q against Rend (grade 3 = 34%).
  const direct = RaidMatch.trainingGround('hammer');
  const [hammer, dummy] = direct.combatants;
  hammer.basic = 9999;
  dummy.basic = 9999;
  dummy.x = 0;
  dummy.z = hammer.z + 1.5;
  assert.equal(direct.cast(0, 0), true);
  let directRaw = 0;
  let directMitigated = 0;
  const seen = new Set();
  for (let i = 0; i < 40; i++) {
    hammer.basic = 9999;
    direct.step();
    for (const change of direct.healthChanges) {
      if (seen.has(change)) continue;
      seen.add(change);
      if (change.from === 0 && change.target === 1 && change.skill === 0 && change.amount < 0) {
        directRaw += Math.round(change.beforeDefense ?? -change.amount);
        directMitigated += -change.amount;
      }
    }
  }

  const measuredHammer = measureHeroSkills('hammer', { targetGrade: 3 });
  assert.equal(measuredHammer.skills[0].rawTotal, directRaw);
  assert.equal(measuredHammer.skills[0].mitigatedTotal, directMitigated);
  assert.equal(measuredHammer.skills[0].objectiveDamageScale, 0.75);
  assert.equal(measuredHammer.skills[0].effects.slow?.percent, 10);
  // A 0.5 m hop under the jump's gravity.
  assert.equal(measuredHammer.skills[1].effects.knockUpSeconds, 0.3);
  assert.equal(measuredHammer.skills[2].hitCount, 4);
  assert.equal(measuredHammer.skills[3].effects.stunSeconds, 1.5);

  // Multi-projectile repeat-hit scaling: Longshot Q (7 arrows, 20% repeat).
  const longshot = measureHeroSkills('longshot', { targetGrade: 3 });
  assert.equal(longshot.skills[0].projectileCount, 7);
  assert.equal(longshot.skills[0].repeatHitScale, 0.2);
  assert.equal(longshot.skills[0].hitCount, 7);
  assert.ok(longshot.skills[0].rawHits[0] > longshot.skills[0].rawHits[1]);
  assert.equal(longshot.skills[1].hitCount, 4);
  assert.equal(longshot.skills[2].hitCount, 5);
  assert.equal(longshot.skills[3].piercesShield, true);
  assert.equal(longshot.skills[3].pierceScale, 0.5);

  // Magnus measures both Battle and Shield modes.
  const magnus = measureHeroSkills('magnus', { targetGrade: 3 });
  assert.ok(magnus.alternateSkills && magnus.alternateSkills.length === 4);
  assert.ok(magnus.skills[0].rawTotal > 0, 'Magnus battle Q damage');
  assert.ok(magnus.skills[1].effects.barrier?.amount > 0, 'Magnus battle W barrier');
  assert.equal(magnus.skills[2].effects.damageDealtBuff?.percent, 15);
  assert.equal(magnus.skills[3].effects.defenseRaisePercent, 5);
  assert.ok(magnus.alternateSkills[0].rawTotal > 0, 'Magnus shield Q charge damage');
  assert.equal(magnus.alternateSkills[1].effects.tauntSeconds, 1);
  assert.ok((magnus.alternateSkills[2].effects.healSelf ?? 0) > 0, 'Magnus shield E heal');

  // Special mechanics: Hof R detonation, Kali W poison, Froze W/E, Rildin Q/W, Drizz E, Alice/Freesia ally+enemy.
  const hof = measureHeroSkills('hof', { targetGrade: 3 });
  assert.ok(hof.skills[0].rawTotal > 0, 'Hof Q turret damage');
  assert.ok(hof.skills[3].rawTotal > 0, 'Hof R detonation damage');
  assert.equal(hof.skills[3].objectiveDamageScale, 0.5);

  const kali = measureHeroSkills('kali', { targetGrade: 3 });
  assert.equal(kali.skills[1].hitCount, 3, 'Kali W poison ticks');
  assert.equal(kali.skills[3].recasts, 3, 'Kali R recasts');

  const froze = measureHeroSkills('froze', { targetGrade: 3 });
  assert.ok(froze.skills[1].rawTotal > 0, 'Froze W hits frostbitten target');
  assert.ok(froze.skills[2].hitCount >= 6, 'Froze E counter ice blades');

  const rildin = measureHeroSkills('rildin', { targetGrade: 3 });
  assert.equal(rildin.skills[0].recasts, 4, 'Rildin Q 4-slash combo');
  assert.equal(rildin.skills[1].effects.stunSeconds, 1, 'Rildin W counter stun');
  assert.ok(rildin.skills[1].rawTotal > 0, 'Rildin W counter damage');

  const drizz = measureHeroSkills('drizz', { targetGrade: 3 });
  assert.ok(drizz.skills[2].rawTotal > 0, 'Drizz E jump-required slam');

  const alice = measureHeroSkills('alice', { targetGrade: 3 });
  assert.ok(alice.skills[1].rawTotal > 0 && (alice.skills[1].effects.healAlly ?? 0) > 0);
  assert.ok(alice.skills[2].rawTotal > 0 && (alice.skills[2].effects.barrier?.amount ?? 0) > 0);

  const freesia = measureHeroSkills('freesia', { targetGrade: 3 });
  assert.equal(freesia.skills[0].hitCount, 3);
  assert.ok((freesia.skills[0].effects.healAlly ?? 0) > 0);
  assert.ok(freesia.skills[1].effects.blindSeconds > 0);
  assert.ok((freesia.skills[1].effects.barrier?.amount ?? 0) > 0);
  assert.ok(freesia.skills[2].rawTotal > 0, 'Freesia E decoy explosion');
  assert.equal(freesia.skills[3].recasts, 2);
  assert.equal(freesia.skills[3].effects.defenseBreak?.armor, 10);
});

test('all 17 original heroes measure cleanly, cache deterministically, and scale across defense grades', () => {
  for (const hero of ORIGINAL_HERO_IDS) {
    const first = measureHeroSkills(hero, { targetGrade: 3 });
    const second = measureHeroSkills(hero, { targetGrade: 3 });
    assert.strictEqual(first, second, `${hero} measurement should be cached`);
    assert.equal(first.skills.length, 4, `${hero} has 4 skills`);
    const totalDamage = first.skills.reduce((sum, sk) => sum + sk.rawTotal, 0);
    assert.ok(totalDamage > 0, `${hero} deals positive skill damage across kit`);

    // Check monotonic mitigation from grade 2 (28%) -> grade 5 (42%).
    const byGrade = DEFENSE_GRADES.map((grade) => measureHeroSkills(hero, { targetGrade: grade }));
    for (let s = 0; s < 4; s++) {
      for (let g = 1; g < byGrade.length; g++) {
        assert.ok(
          byGrade[g].skills[s].mitigatedTotal <= byGrade[g - 1].skills[s].mitigatedTotal,
          `${hero} slot ${s} grade ${DEFENSE_GRADES[g]} <= grade ${DEFENSE_GRADES[g - 1]}`,
        );
      }
    }
  }
});

test('comparison table includes all 17 original heroes and sorts accurately by every column', () => {
  const rows = buildHeroComparisonRows();
  assert.equal(rows.length, 17);
  assert.deepEqual(
    rows.map((r) => r.hero),
    [...ORIGINAL_HERO_IDS],
  );

  const byHpDesc = sortHeroComparison(rows, 'hp', 'desc');
  assert.equal(byHpDesc[0].hero, 'magnus');
  assert.equal(byHpDesc[byHpDesc.length - 1].hp, 950);

  const byHpAsc = sortHeroComparison(rows, 'hp', 'asc');
  assert.equal(byHpAsc[0].hp, 950);
  assert.equal(byHpAsc[byHpAsc.length - 1].hero, 'magnus');

  for (const column of [
    'basicDps',
    'basicAttack',
    'attacksPerSecond',
    'basicRange',
    'armorPercent',
    'magicResistPercent',
    'regenPercentPerSecond',
  ]) {
    const asc = sortHeroComparison(rows, column, 'asc');
    const desc = sortHeroComparison(rows, column, 'desc');
    for (let i = 1; i < asc.length; i++) {
      assert.ok(asc[i - 1][column] <= asc[i][column], `${column} asc at ${i}`);
      assert.ok(desc[i - 1][column] >= desc[i][column], `${column} desc at ${i}`);
    }
  }

  // Magnus has null rage; null must always sort last in both directions.
  const rageAsc = sortHeroComparison(rows, 'rageToFull', 'asc');
  const rageDesc = sortHeroComparison(rows, 'rageToFull', 'desc');
  assert.equal(rageAsc[rageAsc.length - 1].hero, 'magnus');
  assert.equal(rageDesc[rageDesc.length - 1].hero, 'magnus');
  assert.equal(rageAsc[0].hero, 'freesia');
  assert.equal(rageDesc[0].hero, 'rildin');

  // Verify shared sortable table direction toggle and hit sequence formatter.
  assert.equal(nextSortDirection(undefined, 'desc', 'hp', 'desc'), 'desc');
  assert.equal(nextSortDirection('hp', 'desc', 'hp', 'desc'), 'asc');
  assert.equal(nextSortDirection('hp', 'asc', 'hp', 'desc'), 'desc');
  assert.equal(nextSortDirection('hp', 'asc', 'hero', 'asc'), 'asc');

  assert.equal(formatHitSequence([]), '0');
  assert.equal(formatHitSequence([36]), '36');
  assert.equal(formatHitSequence([12, 12, 12, 12]), '12×4 = 48');
  assert.equal(formatHitSequence([20, 4, 4, 4, 4, 4, 4]), '20 + 4×6 = 44');
});

test('the original formulas use skill rank and the appropriate equipment bonus', () => {
  const ranks = { ranks: [4, 1, 1] };
  const longshot = measureHeroSkills('longshot', {
    loadout: ranks,
    modifiers: { basicAttack: 100, power: 10 },
  });
  assert.deepEqual(longshot.skills[0].rawHits, [230, 46, 46, 46, 46, 46, 46]);
  assert.deepEqual(longshot.skills[2].rawHits, [70, 70, 70, 70, 70]);

  const freesia = measureHeroSkills('freesia', {
    loadout: { ranks: [1, 4, 1] },
    modifiers: { power: 100 },
  });
  assert.equal(freesia.skills[1].rawTotal, 240);
  assert.equal(freesia.skills[1].effects.barrier?.amount, 270);

  const abyss = measureHeroSkills('abyss', { loadout: { ranks: [1, 1, 4] } });
  assert.equal(abyss.skills[2].hitCount, 4);
  assert.equal(championDamage('theresa', 'magic', 1000, { magicResistance: 8 }), 674);
});
