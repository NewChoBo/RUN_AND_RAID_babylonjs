import type { TrailDraw, TrailRow } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { DashRibbonStyle } from '#content/combat/hero-fx/types.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import { actionLocked } from '#game/combat/crowd-control.ts';
import { combatantHeight } from '#game/combat/combatant-height.ts';
import { skillKeys } from '#game/combat/skills/skill-rule.ts';
import { currentActorPosition, type FxActorPosition } from '../effect-space.ts';

/** How many cross-sections each streak is drawn with, from the shoulder to its tail. */
const sections = 12;
/** Where the shoulders stand without a posed body: half their span across, and their heights. */
const standIn = { half: 0.29, left: 0.76, right: 1 } as const;

const byte = (share: number) =>
  Math.round(Math.max(0, Math.min(1, share)) * 255)
    .toString(16)
    .padStart(2, '0');
const hex = (red: number, green: number, blue: number) =>
  '#' + byte(red) + byte(green) + byte(blue);

/**
 * The streaks of wind a rushing hero leaves off both shoulders: for each a strip that bends out
 * and down behind the shoulder, as long as the rush has run lately. Each pair of a style's edges is
 * one strip; their colours and strengths fade to nothing at both ends of the streak.
 * `shoulders` gives where a posed body's shoulders stand, left then right.
 */
export function dashWindDraws(
  view: CombatView,
  subtick: number,
  position: FxActorPosition = currentActorPosition,
  shoulders?: (slot: number) => readonly [Vec3, Vec3] | undefined,
): TrailDraw[] {
  const draws: TrailDraw[] = [];
  if (view.result) return draws;
  for (const r of view.combatants) {
    const dash = r.dash;
    const profile = dash && skillFx(`${r.hero}:${skillKeys[dash.skill]}`)?.dashRibbon;
    if (
      !dash ||
      !profile ||
      r.respawn ||
      actionLocked(r) ||
      r.heroView.rootedTicks ||
      combatantHeight(r, subtick) > 0
    )
      continue;
    const age = dash.elapsed + subtick;
    const center = position(r, subtick, false);
    const tail = position(r, subtick - Math.min(age, profile.trailTicks), false);
    const dx = center.x - tail.x,
      dz = center.z - tail.z;
    const length = Math.min(profile.maxLength, Math.hypot(dx, dz));
    if (length < 0.1 || age >= dash.ticks) continue;
    const yaw = Math.atan2(dx, dz);
    const across = { x: Math.cos(yaw), z: -Math.sin(yaw) };
    const posed = shoulders?.(r.slot);
    const [left, right] = posed ?? [
      {
        x: center.x - across.x * standIn.half,
        y: r.floor + standIn.left,
        z: center.z - across.z * standIn.half,
      },
      {
        x: center.x + across.x * standIn.half,
        y: r.floor + standIn.right,
        z: center.z + across.z * standIn.half,
      },
    ];
    const width = posed
      ? Math.hypot(left.x - right.x, left.y - right.y, left.z - right.z) / (2 * standIn.half)
      : 1;
    const leftSign = (left.x - right.x) * across.x + (left.z - right.z) * across.z > 0 ? 1 : -1;
    const opacity = Math.min(1, age, dash.ticks - age);
    if (opacity <= 0) continue;
    for (const [anchor, side] of [
      [left, leftSign],
      [right, -leftSign],
    ] as const)
      draws.push(...streak(profile, anchor, yaw, side * width, width, length, opacity));
  }
  return draws;
}

/** One shoulder's streak: the strips between each pair of the style's edges. */
function streak(
  { curve, flare, edges }: DashRibbonStyle,
  anchor: Vec3,
  yaw: number,
  sideways: number,
  upward: number,
  length: number,
  opacity: number,
): TrailDraw[] {
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  /** A point of the streak's own shape, turned and stretched onto the world. */
  const place = (x: number, y: number, back: number): Vec3 => {
    const [lx, ly, lz] = [x * sideways, y * upward, -back * length];
    return {
      x: anchor.x + lx * cos + lz * sin,
      y: anchor.y + ly,
      z: anchor.z - lx * sin + lz * cos,
    };
  };
  const strips: TrailDraw[] = [];
  for (let edge = 1; edge < edges.length; edge++) {
    const [innerOffset, ...inner] = edges[edge - 1]!;
    const [outerOffset, ...outer] = edges[edge]!;
    const rows: TrailRow[] = [];
    for (let index = 0; index <= sections; index++) {
      const t = index / sections;
      const bend = Math.sin(Math.PI * t);
      const x = curve * bend + flare * t;
      const y = 0.17 * bend - 0.22 * t;
      const at = (offset: number) => place(x + offset * bend, y + offset * bend, t);
      rows.push({ inner: at(innerOffset), outer: at(outerOffset), alpha: bend, along: t });
    }
    strips.push({
      kind: 'trail',
      rows,
      innerColor: hex(inner[0]!, inner[1]!, inner[2]!),
      outerColor: hex(outer[0]!, outer[1]!, outer[2]!),
      innerOpacity: inner[3]! * opacity,
      outerOpacity: outer[3]! * opacity,
      roughness: 0,
    });
  }
  return strips;
}
