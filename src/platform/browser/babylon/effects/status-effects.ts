import {
  Color3,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  Texture,
  VertexData,
  type Material,
  type Scene,
} from '@babylonjs/core';
import { CombatEffectKind } from '#game/combat/effect-kind.ts';
import { pawnConditions, type PawnConditions } from '#game/combat/pawn-feedback.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatPoint, Team } from '#game/combat/combat-state.ts';
import { feetHeight } from '#game/combat/combat-floor.ts';
import { effectMaterial } from '@run-and-raid/engine-driver-babylon/effect-material.ts';
import { t } from '#content/locales/locale.ts';
import type { TranslationKey } from '#content/locales/resources.ts';
import { createStatusLabels } from './status-labels.ts';
import { createStatusGround } from './status-ground.ts';
import { lightSpriteMaterial } from './light-sprite.ts';
import {
  createRestMistSampler,
  phaseAura,
  restMistLook,
} from '#presentation/combat/effects/status/status-aura.ts';
import { createFlightLights } from './flight-lights.ts';

type Point = [number, number, number];
export type GlyphStroke = readonly (readonly [number, number])[];
export const statusGlyphs = {
  // A crossed speech bubble, a dizzy swirl, an anger mark, a closed eye and an ice crystal.
  [CombatEffectKind.Confuse]: [
    // The original marks confusion with a white swirl over the head.
    Array.from({ length: 27 }, (_, i) => {
      const angle = (i * Math.PI) / 6;
      const radius = 0.03 + 0.0075 * i;
      return [radius * Math.cos(angle), radius * Math.sin(angle)] as const;
    }),
  ],
  [CombatEffectKind.Silence]: [
    [
      [-0.2, 0.13],
      [0.2, 0.13],
      [0.2, -0.07],
      [-0.04, -0.07],
      [-0.14, -0.16],
      [-0.14, -0.07],
      [-0.2, -0.07],
      [-0.2, 0.13],
    ],
    [
      [-0.19, -0.18],
      [0.19, 0.2],
    ],
  ],
  [CombatEffectKind.Taunt]: [
    [
      [-0.18, 0.03],
      [-0.08, 0.07],
      [-0.03, 0.18],
    ],
    [
      [0.04, 0.16],
      [0.08, 0.08],
      [0.18, 0.04],
    ],
    [
      [0.17, -0.04],
      [0.08, -0.08],
      [0.04, -0.17],
    ],
    [
      [-0.04, -0.18],
      [-0.08, -0.08],
      [-0.18, -0.04],
    ],
  ],
  [CombatEffectKind.Blind]: [
    [
      [-0.23, 0.07],
      [-0.11, -0.025],
      [0, -0.05],
      [0.11, -0.025],
      [0.23, 0.07],
    ],
    [
      [-0.12, -0.02],
      [-0.18, -0.12],
    ],
    [
      [0, -0.04],
      [0, -0.15],
    ],
    [
      [0.12, -0.02],
      [0.18, -0.12],
    ],
  ],
  [CombatEffectKind.Frostbite]: [
    [
      [-0.17, -0.01],
      [0.02, 0.24],
      [0.17, 0.015],
      [-0.02, -0.22],
      [-0.17, -0.01],
    ],
    [
      [0.02, 0.24],
      [0.055, -0.025],
      [-0.02, -0.22],
    ],
    [
      [-0.17, -0.01],
      [0.055, -0.025],
      [0.17, 0.015],
    ],
  ],
} satisfies Partial<Record<CombatEffectKind, GlyphStroke[]>>;
const colors = {
  [CombatEffectKind.Stun]: '#ffffff',
  [CombatEffectKind.Slow]: '#7fdfff',
  [CombatEffectKind.Haste]: '#97ffac',
  [CombatEffectKind.Silence]: '#e3a5ff',
  [CombatEffectKind.Confuse]: '#fff4fb',
  [CombatEffectKind.Taunt]: '#ff8364',
  [CombatEffectKind.Blind]: '#cfbeff',
  [CombatEffectKind.Frostbite]: '#bcf4ff',
};
type Status = keyof typeof colors;
const statuses = Object.keys(colors) as Status[];
const glyphs: Partial<Record<Status, GlyphStroke[]>> = statusGlyphs;

const statusStyles = [
  [CombatEffectKind.Stun, '#ffc457', 'stun'],
  [CombatEffectKind.KnockUp, '#ffe3a3', 'knockedUp'],
  [CombatEffectKind.Stagger, '#ff9b57', 'stagger'],
  [CombatEffectKind.Silence, '#d585ff', 'silence'],
  [CombatEffectKind.Confuse, '#ff9fcb', 'confused'],
  [CombatEffectKind.Taunt, '#ff775a', 'taunted'],
  [CombatEffectKind.Blind, '#ab9af5', 'blind'],
  [CombatEffectKind.Frostbite, '#94f4ff', 'frostbite'],
  [CombatEffectKind.Poison, '#aada55', 'poisoned'],
  [CombatEffectKind.Burn, '#ff955c', 'burning'],
  [CombatEffectKind.Slow, '#86baff', 'slowed'],
] as const satisfies readonly (readonly [keyof PawnConditions, string, TranslationKey<'combat'>])[];
export const hasStatusLabel = (effect: CombatEffectKind) =>
  statusStyles.some(([kind]) => kind === effect);

type StatusPool = {
  cues: Partial<Record<Status, Mesh>>;
  ground?: ReturnType<typeof createStatusGround>;
  labels?: ReturnType<typeof createStatusLabels>;
  phase?: Mesh;
};

function silenceStatusMaterial(scene: Scene) {
  const name = 'silence status';
  const shared = scene.getMaterialByName(name);
  if (shared) return shared;

  const texture = new Texture('./assets/raid/combat-feedback/status-icons/silence.svg', scene);
  texture.hasAlpha = true;
  const material = new StandardMaterial(name, scene);
  material.disableLighting = true;
  material.disableDepthWrite = true;
  material.backFaceCulling = false;
  material.diffuseColor = Color3.Black();
  material.diffuseTexture = material.emissiveTexture = texture;
  material.useAlphaFromDiffuseTexture = true;
  material.transparencyMode = StandardMaterial.MATERIAL_ALPHABLEND;
  return material;
}

function makeStatusMesh(scene: Scene, kind: Status, silenceMaterial: Material) {
  if (kind === CombatEffectKind.Silence) {
    const icon = MeshBuilder.CreatePlane('runner silence', { size: 0.54 }, scene);
    icon.billboardMode = Mesh.BILLBOARDMODE_ALL;
    icon.isPickable = false;
    icon.material = silenceMaterial;
    return icon;
  }
  const positions: number[] = [];
  const indices: number[] = [];
  const tints: number[] = [];
  function polygon(...points: Point[]) {
    const base = positions.length / 3;
    for (const point of points) positions.push(...point);
    for (let i = 2; i < points.length; i++) indices.push(base, base + i - 1, base + i);
  }
  const strokes = glyphs[kind];
  if (strokes) {
    for (const stroke of strokes) {
      for (let i = 1; i < stroke.length; i++) {
        const [x, y] = stroke[i - 1]!;
        const [endX, endY] = stroke[i]!;
        const width = 0.025 / Math.hypot(endX - x, endY - y);
        const nx = (endY - y) * width;
        const ny = (x - endX) * width;
        polygon(
          [x + nx, y + ny, 0],
          [x - nx, y - ny, 0],
          [endX - nx, endY - ny, 0],
          [endX + nx, endY + ny, 0],
        );
      }
    }
  } else {
    // Dazed stars orbit the crown, frost clasps the ankles, and rising wind curls mark haste.
    for (let sector = 0; sector < 3; sector++) {
      const start = (sector * Math.PI * 2) / 3;
      function edge(t: number, top: boolean): Point {
        const angle = start + t * 1.64;
        const radius = kind === CombatEffectKind.Stun ? 0.55 + (top ? 0.075 * t : 0) : 0.46;
        const lift =
          kind === CombatEffectKind.Stun
            ? 0.08 * t
            : kind === CombatEffectKind.Haste
              ? 0.24 * t
              : 0;
        const width = kind === CombatEffectKind.Stun ? 0.085 * t : 0.08 * Math.sin(Math.PI * t);
        return [radius * Math.cos(angle), lift + (top ? width : 0), radius * Math.sin(angle)];
      }
      for (let i = 0; i < 8; i++) {
        polygon(
          edge(i / 8, false),
          edge((i + 1) / 8, false),
          edge((i + 1) / 8, true),
          edge(i / 8, true),
        );
        if (kind === CombatEffectKind.Stun) {
          // Each amber wake widens and brightens toward its moving star.
          for (const t of [i / 8, (i + 1) / 8, (i + 1) / 8, i / 8])
            tints.push(0.5 + 0.5 * t, 0.21 + 0.5 * t, 0.03, 1);
        }
      }
      if (kind === CombatEffectKind.Slow) {
        const [x, y, z] = edge(0.5, false);
        polygon(edge(0.35, false), edge(0.65, false), [x, y - 0.12, z]);
      } else if (kind === CombatEffectKind.Stun) {
        const [x, y, z] = edge(1, false);
        const starSize = 0.21 - sector * 0.03;
        // Two crossed star faces keep the fast-moving silhouette visible from either side.
        for (const plane of [0, Math.PI / 2]) {
          const point = (i: number): Point => {
            const angle = (i * Math.PI) / 5;
            const radius = starSize * (i % 2 ? 0.45 : 1);
            const side = radius * Math.sin(angle);
            return [
              x + side * Math.cos(plane),
              y + radius * Math.cos(angle),
              z + side * Math.sin(plane),
            ];
          };
          for (let i = 0; i < 10; i++) {
            polygon([x, y, z], point(i), point(i + 1));
            tints.push(1, 1, 0.78, 1, 1, 0.69, 0.1, 1, 1, 0.69, 0.1, 1);
          }
        }
      }
    }
  }
  const mesh = new Mesh('runner ' + kind, scene);
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  if (tints.length) data.colors = tints;
  data.applyToMesh(mesh);
  const material = effectMaterial(scene, kind + ' status', colors[kind], 1);
  material.disableLighting = true;
  material.backFaceCulling = false;
  mesh.material = material;
  mesh.isPickable = false;
  if (strokes) mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
  return mesh;
}

export function createStatusEffects(scene: Scene) {
  const silenceMaterial = silenceStatusMaterial(scene);
  const canDrawLabels = !!scene.getEngine().getRenderingCanvas();
  const sources: Partial<Record<Status, Mesh>> = {};
  const pools: StatusPool[] = [];
  // The healing mist of a hero regenerating at the resting rate, around this frame's positions.
  let shown: readonly CombatPoint[] = [];
  const restMist = createRestMistSampler((combatant) => shown[combatant.slot]!);
  const mistLights = {
    mist: createFlightLights(scene, 'rest mist'),
    mote: createFlightLights(scene, 'rest mist mote'),
  };
  /**
   * Make the first combatant's marks before the match, so their shaders compile with it and the
   * first stun does not stop a frame.
   */
  function warm() {
    const pool = (pools[0] ??= { cues: {} });
    (pool.ground ??= createStatusGround(scene)).hide();
    if (canDrawLabels) (pool.labels ??= createStatusLabels(scene)).hide();
    for (const kind of statuses) {
      const mesh = (pool.cues[kind] ??= makeStatusMesh(scene, kind, silenceMaterial));
      sources[kind] ??= mesh;
      mesh.setEnabled(false);
    }
  }
  const draw = (
    view: Pick<CombatView, 'combatants' | 'tick' | 'result'>,
    positions: readonly CombatPoint[],
    subtick: number,
    localTeam: Team,
    barHeight: (slot: number) => number,
    reducedMotion: boolean,
    // How much wider than a hero's the body in a slot stands: the marks around it widen.
    bodyScale: (slot: number) => { readonly around: number } | undefined = () => undefined,
  ) => {
    const now = view.tick + subtick;
    const frame = reducedMotion ? 0 : now;
    const phase = frame * 0.085;
    const hidden = (r: CombatView['combatants'][number]) =>
      !!r.respawn ||
      r.hp <= 0 ||
      !!view.result ||
      (r.team !== localTeam && (r.heroView.concealedUntil ?? 0) > view.tick);
    shown = positions;
    for (const sprite of restMist(view, subtick, undefined, reducedMotion, hidden)) {
      const { color, pattern } = restMistLook[sprite.kind];
      const material = lightSpriteMaterial(scene, color, pattern);
      mistLights[sprite.kind].draw(
        sprite.x,
        sprite.y,
        sprite.z,
        sprite.diameter,
        sprite.opacity,
        material,
      );
    }
    mistLights.mist.end();
    mistLights.mote.end();
    for (let slot = 0; slot < Math.max(pools.length, view.combatants.length); slot++) {
      const r = view.combatants[slot];
      const pool = (pools[slot] ??= { cues: {} });
      if (!r || hidden(r)) {
        for (const kind of statuses) pool.cues[kind]?.setEnabled(false);
        pool.ground?.hide();
        pool.labels?.hide();
        pool.phase?.setEnabled(false);
        continue;
      }
      const active = pawnConditions(view, r);
      const point = positions[slot]!;
      const aura = phaseAura(r, now, reducedMotion);
      if (aura) {
        if (!pool.phase) {
          pool.phase = MeshBuilder.CreateGround(
            'runner phase aura',
            { width: 1, height: 1 },
            scene,
          );
          pool.phase.isPickable = false;
          pool.phase.material = lightSpriteMaterial(
            scene,
            aura.color,
            aura.pattern,
            aura.roughness,
          );
        }
        pool.phase.position.set(point.x, r.floor + 0.045, point.z);
        pool.phase.scaling.set(aura.diameter, 1, aura.diameter);
        pool.phase.rotation.y = aura.rotation;
        pool.phase.visibility = aura.opacity;
        pool.phase.setEnabled(true);
      } else pool.phase?.setEnabled(false);
      const harmful = statusStyles.filter(([kind]) => active[kind]);
      if (harmful.length) {
        const ground = (pool.ground ??= createStatusGround(scene));
        ground.draw(
          point,
          harmful.map(([, color]) => color),
          now,
          reducedMotion,
          r.floor,
        );
      } else pool.ground?.hide();
      const glyphCount =
        Number(!!active.silence) +
        Number(!!active.confuse) +
        Number(!!active.taunt) +
        Number(!!active.blind) +
        Number(!!active.frostbite);
      let glyphX = (1 - glyphCount) * 0.27;
      const height = feetHeight(r, subtick);
      const aboveBar = height + barHeight(slot);
      const around = bodyScale(slot)?.around ?? 1;
      for (const kind of statuses) {
        if (!active[kind]) {
          pool.cues[kind]?.setEnabled(false);
          continue;
        }
        let mesh = pool.cues[kind];
        if (!mesh) {
          const source = sources[kind];
          mesh = source ? source.clone(source.name) : makeStatusMesh(scene, kind, silenceMaterial);
          sources[kind] ??= mesh;
          pool.cues[kind] = mesh;
        }
        mesh.setEnabled(true);
        if (kind === CombatEffectKind.Stun) {
          mesh.position.set(point.x, aboveBar + 0.52, point.z);
          // The stars circle a wide crown as far out as a hero's.
          mesh.scaling.setAll(around);
          // Even the 18-tick wagon stun shows three quarters of a revolution.
          mesh.rotation.y = (-frame * Math.PI) / 12;
        } else if (kind === CombatEffectKind.Slow || kind === CombatEffectKind.Haste) {
          mesh.position.set(
            point.x,
            height + (kind === CombatEffectKind.Slow ? 0.2 : 0.29),
            point.z,
          );
          mesh.rotation.y = kind === CombatEffectKind.Slow ? -phase / 4 : phase;
          // The ring stands around the ankles, so a wide body would hide one of a hero's size.
          mesh.scaling.set(around, 1, around);
        } else {
          const offset = active.stun ? 1.12 : 0.32;
          mesh.position.set(point.x + glyphX, aboveBar + offset, point.z);
          // The swirl turns about once a second, so it reads as dizziness and not as a still icon.
          if (kind === CombatEffectKind.Confuse) mesh.rotation.z = (-frame * Math.PI) / 15;
          glyphX += 0.54;
        }
      }
      if (canDrawLabels && harmful.length) {
        const labels = (pool.labels ??= createStatusLabels(scene));
        const clearance = active.stun ? (glyphCount ? 1.42 : 0.88) : glyphCount ? 0.62 : 0.17;
        labels.draw(
          point,
          aboveBar + clearance,
          harmful.map(([, color, label]) => ({ text: t('combat', label), color })),
        );
      } else pool.labels?.hide();
    }
  };
  return Object.assign(draw, { warm });
}
