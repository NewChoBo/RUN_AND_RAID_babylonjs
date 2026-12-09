import { Color3, Mesh, MeshBuilder, StandardMaterial, Texture, type Scene } from '@babylonjs/core';
import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatPoint, CombatTarget } from '#game/combat/combat-state.ts';
import { feetHeight } from '#game/combat/combat-floor.ts';

export function createQuarryMarks(
  scene: Scene,
  objectiveMark?: (
    target: CombatTarget,
    tick: number,
  ) => (CombatPoint & { height: number }) | undefined,
) {
  const mask = new Texture('./assets/raid/combat-feedback/particles/spark_05.png', scene);
  mask.getAlphaFromRGB = true;
  const glow = new StandardMaterial('tracking mark magenta', scene);
  glow.opacityTexture = mask;
  glow.disableLighting = glow.disableDepthWrite = true;
  glow.emissiveColor = Color3.FromHexString('#ff49e7');
  const core = glow.clone('tracking mark core')!;
  core.emissiveColor = Color3.FromHexString('#ffddfb');
  const marks: Mesh[] = [];
  function makeMark() {
    const mark = MeshBuilder.CreatePlane('tracking dagger', { width: 0.8, height: 1.25 }, scene);
    mark.material = glow;
    mark.isPickable = false;
    mark.billboardMode = Mesh.BILLBOARDMODE_ALL;
    const light = MeshBuilder.CreatePlane(
      'tracking mark centre',
      { width: 0.18, height: 1 },
      scene,
    );
    light.parent = mark;
    light.material = core;
    light.isPickable = false;
    return mark;
  }
  return (
    view: CombatView,
    positions: readonly CombatPoint[],
    subtick: number,
    barHeight: (slot: number) => number,
  ) => {
    for (const caster of view.combatants) {
      const target = caster.heroView.quarry;
      const combatant = typeof target === 'number' ? view.combatants[target] : undefined;
      const objective =
        typeof target === 'string' ? objectiveMark?.(target, view.tick + subtick) : undefined;
      const point = combatant ? positions[combatant.slot] : objective;
      if (caster.respawn || combatant?.respawn || !point) {
        marks[caster.slot]?.setEnabled(false);
        continue;
      }
      const mark = (marks[caster.slot] ??= makeMark());
      const height = combatant
        ? barHeight(combatant.slot) + feetHeight(combatant, subtick)
        : objective!.height;
      mark.position.set(point.x, height, point.z);
      mark.setEnabled(true);
    }
  };
}
