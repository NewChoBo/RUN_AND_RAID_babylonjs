import type { CrowdControlEffect } from '../../../src/game/combat/crowd-control.ts';
import { CombatEffectKind } from '../../../src/game/combat/effect-kind.ts';
import type {
  AreaAttack,
  NonAttacking,
  ProjectileAttack,
  LockedProjectileAttack,
  ForcedMotion,
} from '../../../src/game/combat/attack-rule.ts';
import type { SectorArea } from '../../../src/game/combat/attack-area.ts';
import type {
  SkillInfo,
  TargetBlink,
  TargetDash,
} from '../../../src/game/combat/skills/skill-rule.ts';

declare function register(skill: SkillInfo): void;
declare function sector(shape: SectorArea): void;
declare function control(effect: CrowdControlEffect): void;
declare function force(effect: ForcedMotion): void;
declare const shot: ProjectileAttack;
declare const lockedShot: LockedProjectileAttack;
declare const immediate: AreaAttack<'cast'>;
declare const landing: AreaAttack<'land'>;
declare const none: NonAttacking;
declare const dash: TargetDash;
declare const blink: TargetBlink;

register({ kind: 'leap', range: 10, attack: landing });
register({ kind: 'direction', attack: shot });
register({ kind: 'target', range: 10, attack: lockedShot });
// @ts-expect-error A locked projectile requires a selected target.
register({ kind: 'direction', attack: lockedShot });
// @ts-expect-error Directional projectiles belong to direction skills.
register({ kind: 'target', range: 10, attack: shot });
register({ kind: 'direction', attack: none, range: 5, travelTicks: 30 });
register({
  kind: 'direction',
  attack: none,
  range: 5,
  travelTicks: 30,
  aerialVolley: true,
  airSteering: true,
});
register({ kind: 'target', attack: none, range: 5, movement: dash });
register({ kind: 'target', attack: none, range: 5, movement: blink });
register({
  kind: 'target',
  attack: none,
  range: 5,
  allowAlly: 'includingSelf',
  allyEffect: 'barrier',
});
// @ts-expect-error Air steering requires an aerial volley.
register({ kind: 'direction', attack: none, range: 5, travelTicks: 30, airSteering: true });
// @ts-expect-error A direction projectile cannot carry dash parameters.
register({ kind: 'direction', attack: shot, range: 5, travelTicks: 30 });
// @ts-expect-error An enemy-only skill cannot carry an ally effect.
register({ kind: 'target', attack: none, range: 5, allyEffect: 'heal' });
// @ts-expect-error Recasting a dash resolves its attack on dashEnd.
register({ kind: 'pulse', range: 5, attack: immediate, recastDuringDash: true });
// @ts-expect-error The impact of a leap runs at touchdown.
register({ kind: 'leap', range: 10, attack: immediate });
// @ts-expect-error Ground placement needs an explicit cast range.
register({ kind: 'leap', attack: landing });
// @ts-expect-error A ward cannot launch an enemy projectile.
register({ kind: 'ward', range: 10, attack: shot });
// @ts-expect-error A sector must specify its angular boundary.
sector({ kind: 'sector', radius: 5 });
// @ts-expect-error The duration of a crowd control effect is required.
control({ kind: 'silence' });
control({ kind: 'taunt', ticks: 30 });
control({ kind: CombatEffectKind.Slow, ticks: 30, percent: 20, delay: 0 });
// @ts-expect-error A shared FX ID does not make a barrier a crowd control rule.
control({ kind: CombatEffectKind.Barrier, ticks: 30 });
// @ts-expect-error Only a slow has a percentage.
control({ kind: 'blind', ticks: 30, percent: 20 });
force({ kind: CombatEffectKind.Push, distance: 2.5 });
// A knock-up's airborne time follows from its height under gravity.
force({ kind: 'knockUp' });
force({ kind: 'knockUp', apexMetres: 0.5 });
// @ts-expect-error The airborne time is not declared; gravity sets it.
force({ kind: 'knockUp', ticks: 30 });
