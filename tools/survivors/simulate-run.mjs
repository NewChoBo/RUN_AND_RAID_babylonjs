// Plays survivors runs with a bot and reports how long it lasts and how fast it kills.
//
//   node --experimental-strip-types tools/survivors/simulate-run.mjs [--heroes a,b] [--seeds 1,2,3]
//        [--bot kite|stand] [--json]
//
// The bot reads only what a player sees: monsters, gems, lightning rings and attack warnings.
// The same heroes, seeds and bot give the same table, so two versions of a stage can be compared.
import { log, table } from 'node:console';
import process from 'node:process';
import { loadHeroes } from '#game/heroes/hero-catalog.ts';
import { survivalRunField } from '#game/survivors/survival-practice.ts';
import { fieldSkills } from '#game/session/field-session.ts';

const args = Object.fromEntries(
  process.argv.slice(2).flatMap((arg, index, all) => {
    if (!arg.startsWith('--')) return [];
    const next = all[index + 1];
    return [[arg.slice(2), next && !next.startsWith('--') ? next : true]];
  }),
);
const heroes = String(args.heroes ?? 'hammer,longshot,flare,kaiken,hof,rildin').split(',');
const seeds = String(args.seeds ?? '1,2,3')
  .split(',')
  .map(Number);
const bot = args.bot === 'stand' ? 'stand' : 'kite';
/** A run that neither ends nor is lost by then is stopped: twenty minutes of game time. */
const tickLimit = 20 * 60 * 30;

await loadHeroes([...heroes, 'rend']);

/** How far `point` is from the segment `from`–`to`. */
function segmentDistance(point, from, to) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const length = dx * dx + dz * dz || 1;
  const along = Math.max(
    0,
    Math.min(1, ((point.x - from.x) * dx + (point.z - from.z) * dz) / length),
  );
  return Math.hypot(point.x - from.x - dx * along, point.z - from.z - dz * along);
}

/** One step of the bot: where to walk, what to cast, what to pick. */
function decide(game) {
  const { run, match } = game;
  const me = game.combatant;
  const input = { move: { x: 0, z: 0 }, jump: false, auto: true, shoot: false };
  if (run.choices) return { ...input, choose: 0 };
  // Spend skill points on Q, W, E and R in turn.
  if (run.skillPoints) input.upgrade = fieldSkills[run.level % fieldSkills.length];
  const monsters = match.combatants.filter(
    (other) => other.slot !== me.slot && !other.respawn && run.enemyKind(other.slot),
  );
  let nearest;
  let gap = Infinity;
  for (const monster of monsters) {
    const away = Math.hypot(monster.x - me.x, monster.z - me.z);
    if (away < gap) [nearest, gap] = [monster, away];
  }
  if (nearest) {
    const ready = fieldSkills.findIndex((_, slot) => game.canUseSkill(slot));
    const reach = ready >= 0 ? game.skillRange(ready) : 0;
    if (ready >= 0 && gap <= Math.max(reach, 3.5)) {
      input.skill = fieldSkills[ready];
      input.target = { x: nearest.x, z: nearest.z };
      input.skillTarget = nearest.slot;
    }
  }
  if (bot === 'stand') return input;

  let x = 0;
  let z = 0;
  const push = (fromX, fromZ, weight) => {
    const dx = me.x - fromX;
    const dz = me.z - fromZ;
    const away = Math.hypot(dx, dz) || 1;
    x += (dx / away) * weight;
    z += (dz / away) * weight;
  };
  // A hero that shoots keeps out of biting reach, harder the nearer a monster is. One that
  // fights in hand closes on the nearest monster and circles it, and backs off while badly hurt.
  const reach = game.definition.basicReach(me, match.tick);
  const hurt = me.hp < me.stats.hp * 0.35;
  if (reach > 4 || hurt) {
    for (const monster of monsters) {
      const away = Math.hypot(monster.x - me.x, monster.z - me.z);
      if (away < 6) push(monster.x, monster.z, (6 - away) / 6 / Math.max(0.6, away));
    }
    if (nearest && gap > reach * 0.9 && !hurt) push(nearest.x, nearest.z, -0.5);
  } else if (nearest) {
    if (gap > reach * 0.8) push(nearest.x, nearest.z, -1);
    else {
      x += (nearest.z - me.z) / (gap || 1);
      z += -(nearest.x - me.x) / (gap || 1);
    }
  }
  // Leave lightning rings and warned areas.
  for (const strike of run.strikes) {
    if (strike.strikeTick < match.tick) continue;
    const away = Math.hypot(strike.x - me.x, strike.z - me.z);
    if (away < strike.radius + 0.8) push(strike.x, strike.z, 3);
  }
  for (const warning of run.telegraphs ?? []) {
    if (warning.strikeTick < match.tick) continue;
    if (warning.shape === 'line') {
      if (segmentDistance(me, warning.from, warning.to) > warning.halfWidth + 1) continue;
      // Step off the line sideways, to the side the bot already stands on.
      const dx = warning.to.x - warning.from.x;
      const dz = warning.to.z - warning.from.z;
      const length = Math.hypot(dx, dz) || 1;
      const side = (me.x - warning.from.x) * dz - (me.z - warning.from.z) * dx >= 0 ? 1 : -1;
      x += (dz / length) * side * 4;
      z += (-dx / length) * side * 4;
    } else {
      const away = Math.hypot(warning.x - me.x, warning.z - me.z);
      if (away < warning.radius + 0.8) push(warning.x, warning.z, 4);
    }
  }
  // With nothing pressing, walk to the nearest gem.
  if (Math.hypot(x, z) < 0.25 && run.gems.length) {
    let gem;
    let best = Infinity;
    for (const candidate of run.gems) {
      const away = Math.hypot(candidate.x - me.x, candidate.z - me.z);
      if (away < best) [gem, best] = [candidate, away];
    }
    if (gem && best < 14) push(gem.x, gem.z, -1);
  }
  // Keep to the middle of the field.
  const out = Math.hypot(me.x, me.z);
  if (out > 35) push(0, 0, -(out - 35) / 5);
  const length = Math.hypot(x, z);
  if (length > 0.05) input.move = { x: x / length, z: z / length };
  return input;
}

function play(hero, seed) {
  const game = survivalRunField(hero, seed);
  const { run } = game;
  const seen = new Set();
  let guard = 0;
  let taken = 0;
  let lowest = 1;
  while (!run.outcome && run.elapsedTicks < tickLimit && guard++ < tickLimit * 2) {
    const before = game.combatant.hp;
    game.step(decide(game));
    taken += Math.max(0, before - game.combatant.hp);
    lowest = Math.min(lowest, game.combatant.hp / game.combatant.stats.hp);
    for (const other of game.match.combatants) {
      const kind = !other.respawn && run.enemyKind(other.slot);
      if (kind) seen.add(kind);
    }
  }
  const seconds = run.elapsedTicks / game.tickRate;
  return {
    hero,
    seed,
    outcome: run.outcome ?? 'timeout',
    round: run.round,
    seconds: Math.round(seconds),
    kills: run.kills,
    killsPerMinute: +(run.kills / (seconds / 60)).toFixed(1),
    level: run.level,
    damageTaken: Math.round(taken),
    lowestHpPercent: Math.round(Math.max(0, lowest) * 100),
    kinds: seen.size,
  };
}

const results = heroes.flatMap((hero) => seeds.map((seed) => play(hero, seed)));
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const summary = {
  bot,
  runs: results.length,
  victories: results.filter((result) => result.outcome === 'victory').length,
  meanRound: +mean(results.map((result) => result.round)).toFixed(2),
  meanSeconds: Math.round(mean(results.map((result) => result.seconds))),
  meanKillsPerMinute: +mean(results.map((result) => result.killsPerMinute)).toFixed(1),
  meanLevel: +mean(results.map((result) => result.level)).toFixed(1),
  meanDamageTaken: Math.round(mean(results.map((result) => result.damageTaken))),
  meanLowestHpPercent: Math.round(mean(results.map((result) => result.lowestHpPercent))),
};

if (args.json) log(JSON.stringify({ summary, results }, null, 1));
else {
  table(results);
  table([summary]);
}
