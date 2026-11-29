import {
  defineHero,
  type HeroCombat,
  type HeroEvents,
} from '../../../../game/raid/heroes/hero-definition.ts';
import { RAID_HZ } from '../../../../game/raid/raid-rules.ts';
import type { SkillCast } from '../../../../game/raid/skills/skill-rule.ts';
import { RAID_REAR_Z, raidGroundPointAfter } from '../../../../game/raid/movement/runner-motion.ts';
import { blind, slow } from '../../../../game/raid/combat/raid-control.ts';
import type { RaidPoint, Skill } from '../../../../game/raid/raid-view.ts';
import { field, bolt } from '../../../../game/raid/skills/skill-effects.ts';
import { RAID_PASSIVES_VERSION } from '../../../../game/raid/raid-version.ts';

const flowerGrace = { magicResistancePerPower: 0.25 } as const;
type PlantedEffect = RaidPoint & { skill: Skill; tick: number };

class Freesia implements HeroEvents {
  readonly view = { concealedUntil: 0 };
  decoy?: PlantedEffect;
  traps: PlantedEffect[] = [];
  defenseModifiers(c: HeroCombat) {
    if (c.rulesVersion >= RAID_PASSIVES_VERSION && c.self.hero === 'freesia')
      return { magicResistance: c.stats.power * flowerGrace.magicResistancePerPower };
  }
  onBeforeHits(c: HeroCombat) {
    if (this.decoy && c.tick() - this.decoy.tick >= 2 * RAID_HZ) {
      const point = raidGroundPointAfter(this.decoy, 2 * RAID_HZ);
      for (const id of c.enemies(point, 3)) c.strike(id, { powerScale: 3 }, this.decoy.skill);
      this.decoy = undefined;
    }
    this.traps = this.traps.filter((trap) => {
      const point = raidGroundPointAfter(trap, c.tick() - trap.tick);
      const targets = c.enemies(point, 5);
      if (!targets.length) return point.z + 5 >= RAID_REAR_Z;
      for (const id of targets)
        c.strike(id, { powerScale: 5, control: [slow(3 * RAID_HZ, 30)] }, trap.skill);
      return false;
    });
  }
}
export const freesia = defineHero(
  { hp: 96, basicAttack: 12, power: 10, reach: 8, cooldown: 32, radius: 4 },
  () => new Freesia(),
  {
    q: {
      ...field(
        { powerScale: 2 },
        { count: 3, intervalTicks: RAID_HZ, effect: { kind: 'healAllies', powerScale: 1 } },
        { kind: 'circle', radius: 6 },
      ),
      apply(c: HeroCombat, cast: SkillCast<'field'>) {
        c.placeField(cast.skill, cast.point, 6, {
          count: 3,
          intervalTicks: RAID_HZ,
          effect: { kind: 'damageEnemies', hit: { powerScale: 1 } },
        });
        c.record(cast.skill, cast.point, 'ground');
      },
    },
    w: {
      ...bolt({ powerScale: 2, control: [blind(75)] }, { range: 15 }),
      allowAlly: 'includingSelf',
      allyEffect: 'barrier',
      apply(c: HeroCombat, cast: SkillCast<'target'>) {
        if (typeof cast.target === 'number' && c.ally(cast.target)) {
          c.barrier(cast.target, 12, 75);
          c.guardControl(cast.target, 75);
        }
        c.record(cast.skill, cast.point);
      },
    },
    e: {
      kind: 'pulse',
      attack: { kind: 'none', area: { kind: 'circle', radius: 3 } },
      apply(c, cast, state) {
        state.decoy = { x: c.self.x, z: c.self.z, skill: cast.skill, tick: c.tick() };
        state.view.concealedUntil = c.tick() + 2 * RAID_HZ;
        c.record(cast.skill, c.self, 'ground');
      },
    },
    r: {
      kind: 'field',
      range: 15,
      attack: { kind: 'none', area: { kind: 'circle', radius: 5 } },
      apply(c, cast, state) {
        state.traps.push({ ...cast.point, skill: cast.skill, tick: c.tick() });
        c.record(cast.skill, cast.point, 'ground');
      },
    },
  },
);
