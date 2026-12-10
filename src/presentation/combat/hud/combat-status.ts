import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatantView } from '#game/combat/combat-state.ts';
import { pawnConditions } from '#game/combat/pawn-feedback.ts';
import { statEffectTotals, type CombatStatKey } from '#game/combat/stat-effects.ts';
import { healthMeter } from './health-display.ts';

export type CombatStatusTone = 'buff' | 'debuff' | 'resource';

/** Longer than any match: an effect left this long counts as lasting for good. */
const permanentTicks = 1e6;

/** The `raid` locale key that names an entry. */
export type CombatStatusLabel =
  | 'abyssField'
  | 'armorBroken'
  | 'blind'
  | 'confused'
  | 'burning'
  | 'concealed'
  | 'controlImmune'
  | 'damageUp'
  | 'damageWard'
  | 'defenseBroken'
  | 'effectShield'
  | 'firingStacks'
  | 'frostbite'
  | 'guardActive'
  | 'haste'
  | 'iceCounterActive'
  | 'iceCrystals'
  | 'knockedUp'
  | 'magnusBattle'
  | 'magnusBolt'
  | 'magnusField'
  | 'magnusFury'
  | 'poisonArmed'
  | 'poisoned'
  | 'resistanceBroken'
  | 'respawnInvulnerable'
  | 'resting'
  | 'rildinFury'
  | 'shadowCombo'
  | 'silence'
  | 'slow'
  | 'stagger'
  | 'stun'
  | 'taunted'
  | 'vulnerable';

/** One line of a combatant's status list: its tone, its label and the ticks it has left. */
export interface CombatStatusEntry {
  readonly tone: CombatStatusTone;
  readonly label: CombatStatusLabel;
  readonly params?: Readonly<Record<string, number>>;
  /** Ticks left at the combatant's tick rate. Zero when it lasts until something ends it. */
  readonly ticks: number;
}

/**
 * Everything a combatant is under: crowd control, damage over time, buffs and debuffs on its
 * numbers, protections and the resources its hero counts. Empty while it is down. Every mode's
 * HUD shows the same list.
 */
export function combatStatusEntries(
  view: Pick<CombatView, 'tick' | 'combatants'>,
  combatant: CombatantView,
): CombatStatusEntry[] {
  const entries: CombatStatusEntry[] = [];
  if (combatant.respawn || combatant.hp <= 0) return entries;
  const show = (
    tone: CombatStatusTone,
    active: boolean | number | undefined,
    label: CombatStatusLabel,
    ticks = 0,
    params?: Record<string, number>,
  ) => {
    if (active) entries.push({ tone, label, ticks: Math.max(0, ticks), ...(params && { params }) });
  };
  const { tick } = view;
  const v = healthMeter(combatant, tick);
  const s = pawnConditions(view, combatant);
  const h = combatant.heroView;

  show('debuff', s.stun, 'stun', s.stun);
  show('debuff', !s.stun && s.stagger, 'stagger', s.stagger);
  show('debuff', s.knockUp, 'knockedUp', s.knockUp);
  if (s.slow) show('debuff', true, 'slow', s.slow.ticks, { percent: s.slow.percent });
  show('debuff', s.silence, 'silence', s.silence);
  show('debuff', s.confuse, 'confused', s.confuse);
  show('debuff', s.taunt, 'taunted', s.taunt);
  show('debuff', s.blind, 'blind', s.blind);
  show('debuff', s.frostbite, 'frostbite', s.frostbite);
  show('debuff', s.burn, 'burning');
  show('debuff', s.poison, 'poisoned');

  // Buffs and debuffs on the numbers, with the time of the one that lasts longest.
  const stats = statEffectTotals(combatant, tick);
  const lasting = (key: CombatStatKey, picked: (value: number) => boolean) => {
    let until = tick;
    for (const effect of combatant.statEffects)
      if (effect.until > tick && picked(effect.stats[key] ?? 0))
        until = Math.max(until, effect.until);
    // An effect meant to last the whole match shows no time.
    return until - tick > permanentTicks ? 0 : until - tick;
  };
  const broken = (value: number) => value < 0;
  const raised = (value: number) => value > 0;
  if (stats.armor < 0 && stats.armor === stats.magicResistance)
    show('debuff', true, 'defenseBroken', lasting('armor', broken), { points: -stats.armor });
  else {
    show('debuff', stats.armor < 0, 'armorBroken', lasting('armor', broken), {
      points: -stats.armor,
    });
    show(
      'debuff',
      stats.magicResistance < 0,
      'resistanceBroken',
      lasting('magicResistance', broken),
      {
        points: -stats.magicResistance,
      },
    );
  }
  show(
    'debuff',
    stats.damageTakenPercent > 0,
    'vulnerable',
    lasting('damageTakenPercent', raised),
    {
      percent: stats.damageTakenPercent,
    },
  );
  show('buff', stats.damageDealtPercent > 0, 'damageUp', lasting('damageDealtPercent', raised), {
    percent: stats.damageDealtPercent,
  });

  show(
    'buff',
    v.invulnerable,
    'respawnInvulnerable',
    (combatant.respawnInvulnerableUntil ?? 0) - tick,
  );
  show('buff', v.barrier, 'effectShield', (combatant.barrier?.until ?? 0) - tick, { n: v.barrier });
  show('buff', v.reducedDamage, 'damageWard', combatant.shield);
  show('buff', v.guarding, 'guardActive', (h.guardUntil ?? 0) - tick);
  show('buff', s.haste, 'haste', s.haste);
  show('buff', combatant.resting, 'resting');
  // The longest of what keeps control off: an ally's guard, a held orb, a spin or a guarded dash.
  const dash = combatant.dash;
  const ownRules = combatant.resistingControl
    ? Math.max(combatant.spinTicks, dash ? dash.ticks - dash.elapsed : 0)
    : 0;
  const immunity = Math.max(
    combatant.controlGuardUntil - tick,
    h.orbTicks ?? 0,
    h.controlImmunityTicks ?? 0,
    ownRules,
  );
  show('buff', immunity > 0 || combatant.resistingControl, 'controlImmune', immunity);
  show('buff', (h.concealedUntil ?? 0) > tick, 'concealed', (h.concealedUntil ?? 0) - tick);
  show('buff', (h.phasedUntil ?? 0) > tick, 'abyssField', (h.phasedUntil ?? 0) - tick);
  show('buff', (h.empoweredUntil ?? 0) > tick, 'rildinFury', (h.empoweredUntil ?? 0) - tick);
  show('buff', (h.iceBladesUntil ?? 0) > tick, 'iceCounterActive', (h.iceBladesUntil ?? 0) - tick);
  show(
    'buff',
    (h.magneticFieldUntil ?? 0) > tick,
    'magnusBolt',
    (h.magneticFieldUntil ?? 0) - tick,
  );
  show('buff', (h.attackBoostUntil ?? 0) > tick, 'magnusField', (h.attackBoostUntil ?? 0) - tick);
  if (h.comboPoints !== undefined)
    show('resource', true, 'shadowCombo', 0, { count: h.comboPoints });
  show('resource', !!h.poisonArmed, 'poisonArmed');
  show('resource', h.firingStacks ?? 0, 'firingStacks', 0, { count: h.firingStacks ?? 0 });
  if (h.iceCrystals !== undefined)
    show('resource', true, 'iceCrystals', 0, { count: h.iceCrystals });
  if (h.shieldMode !== undefined)
    show('resource', true, h.shieldMode ? 'magnusFury' : 'magnusBattle');
  return entries;
}
