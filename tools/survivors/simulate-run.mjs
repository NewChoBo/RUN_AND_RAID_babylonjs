// Plays survivors runs with a bot and reports how long it lasts and how fast it kills.
//
//   node --experimental-strip-types tools/survivors/simulate-run.mjs [--heroes a,b] [--seeds 1,2,3]
//        [--bot kite|stand] [--json]
//
// The same heroes, seeds and bot give the same table, so two versions of a stage can be compared.
import { log, table } from 'node:console';
import process from 'node:process';
import { loadHeroes } from '#game/heroes/hero-catalog.ts';
import { survivalRunField } from '#game/survivors/survival-practice.ts';
import { runBotInput } from './run-bot.mjs';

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

function play(hero, seed) {
  const game = survivalRunField(hero, seed);
  const { run } = game;
  const seen = new Set();
  let guard = 0;
  let taken = 0;
  let lowest = 1;
  while (!run.outcome && run.elapsedTicks < tickLimit && guard++ < tickLimit * 2) {
    const before = game.combatant.hp;
    game.step(runBotInput(game, bot));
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
