import { summonPreview } from '#content/combat/hero-fx/catalog.ts';
import type { CombatAim } from '#game/combat/combat-state.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import type { Draw, Ink, NodeFrame } from '@run-and-raid/engine-core/contract/frame.ts';
import type { AssetReport, ModelReport } from '@run-and-raid/engine-core/contract/report.ts';
import type { ModelSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import type { GroundAt } from './ground-aim.ts';

/** The red of a guide on a point the skill cannot take. */
const blockedRed = '#ff727b';

/** The node of the hologram. Scenes keep their own nodes below this. */
export const SUMMON_NODE = 3000;

/** The model id of a summon's hologram. */
export const summonModelId = (url: string) => 'summon.' + url;

const skills = [0, 1, 2, 3] as const;

/** The models of what these heroes' aimed skills set down, for a stage to load. */
export function summonModelSpecs(
  seats: readonly { readonly hero: HeroId; readonly outfit?: string | null }[],
): ModelSpec[] {
  const urls = new Set<string>();
  for (const { hero, outfit } of seats)
    for (const skill of skills) {
      const style = summonPreview(hero, outfit, skill);
      if (style) urls.add(style.model);
    }
  return [...urls].sort().map((url) => ({
    id: summonModelId(url),
    url,
    asset: url.slice(url.lastIndexOf('/') + 1).replace(/\.[a-z]+$/i, ''),
    scale: 1,
    shadows: 'none',
  }));
}

/**
 * Loads the hologram models of the heroes a stage shows, as it learns of them. A model that is
 * on its way or could not load is not asked for again.
 */
export function createSummonModels(
  prepare: (models: readonly ModelSpec[]) => Promise<AssetReport>,
) {
  const asked = new Set<string>();
  const loaded = new Map<string, ModelReport>();
  return {
    want(hero: HeroId, outfit?: string | null) {
      for (const spec of summonModelSpecs([{ hero, outfit }])) {
        if (asked.has(spec.id)) continue;
        asked.add(spec.id);
        void prepare([spec]).then(
          (report) => {
            const model = report.models[spec.id];
            if (model) loaded.set(spec.id, model);
          },
          () => {},
        );
      }
    },
    model: (id: string) => loaded.get(id),
  };
}

/** Metres between two scan lines, and how fast they climb. */
const lineSpacing = 0.09;
const climbPerSecond = 0.35;
/** Seconds for the bright band to sweep from the feet to the top. */
const sweepSeconds = 1.6;
/** The size the hologram takes until its model has loaded. */
const standIn = { height: 0.9, radius: 0.45 };

/**
 * The hologram of what an aimed skill sets down, where it will stand: the model painted in one
 * see-through colour inside a shell of climbing scan lines, with a bright band that sweeps up it
 * and a glow at its foot. Nothing when the skill sets nothing down or has no point yet. A point
 * the skill cannot take turns it red. The point is moved with the caster as it is drawn, like the
 * rest of the guide (`aimGuideDraws`). Until its model has loaded, the shell stands alone.
 */
export function summonPreviewFrame({
  aim,
  hero,
  outfit,
  casterOnScreen,
  groundAt,
  reducedMotion = false,
  seconds,
  model,
}: {
  aim: CombatAim;
  hero: HeroId | undefined;
  outfit?: string | null;
  casterOnScreen?: { x: number; z: number };
  groundAt?: GroundAt;
  reducedMotion?: boolean;
  /** A running clock for the scan lines. */
  seconds: number;
  /** A loaded model by id. */
  model: (id: string) => ModelReport | undefined;
}): { nodes: NodeFrame[]; draws: Draw[] } {
  const none = { nodes: [], draws: [] };
  if (!hero || aim.skill === undefined || !aim.point) return none;
  const style = summonPreview(hero, outfit, aim.skill);
  if (!style) return none;
  const x = aim.point.x + (casterOnScreen ? casterOnScreen.x - aim.origin.x : 0);
  const z = aim.point.z + (casterOnScreen ? casterOnScreen.z - aim.origin.z : 0);
  const y = groundAt?.(x, z) ?? 0;
  const color = aim.status === 'ready' ? style.color : (style.blockedColor ?? blockedRed);
  const id = summonModelId(style.model);
  const loaded = model(id);
  const nodes: NodeFrame[] = [];
  if (loaded) {
    // It holds a resting pose: the first frame of its idle or run take, if it has one.
    const rest = loaded.clips.find(({ name }) => /(idle|run)$/i.test(name));
    nodes.push({
      id: SUMMON_NODE,
      model: id,
      visible: true,
      position: { x, y, z },
      yaw: 0,
      ...(rest && { pose: [{ clip: rest.name, seconds: 0, loop: false, weight: 1 }] }),
      opacity: style.opacity,
      flash: { color, amount: 1 },
    });
  }
  const { foot, head, halfWidth, halfDepth } = loaded?.box ?? {
    foot: 0,
    head: standIn.height,
    halfWidth: standIn.radius,
    halfDepth: standIn.radius,
  };
  const bottom = y + foot;
  const height = Math.max(0.2, head - foot);
  const around = Math.max(0.25, halfWidth, halfDepth) * 1.12;
  const glow = (opacity: number): Ink => ({ color, opacity, blend: 'add' });
  const tall = height * 1.04;
  const draws: Draw[] = [
    {
      kind: 'shape',
      shape: 'cylinder',
      center: { x, y: bottom + height / 2, z },
      size: { x: 2 * around, y: tall, z: 2 * around },
      yaw: 0,
      surface: 'shell',
      ink: glow(0.35),
    },
    { kind: 'disc', center: { x, y: y + 0.03, z }, radius: around, ink: glow(0.28) },
  ];
  // Reduced motion holds the lines still and leaves out the sweeping band.
  const climb = reducedMotion ? 0 : (seconds * climbPerSecond) % lineSpacing;
  const shellBottom = bottom + height / 2 - tall / 2;
  for (let line = climb; line < tall; line += lineSpacing)
    draws.push({
      kind: 'ring',
      center: { x, y: shellBottom + line, z },
      radius: around,
      thickness: 0.012,
      ink: glow(0.5),
    });
  if (!reducedMotion)
    draws.push({
      kind: 'shape',
      shape: 'cylinder',
      center: { x, y: bottom + ((seconds / sweepSeconds) % 1) * height, z },
      size: { x: 2 * around * 1.01, y: height * 0.035, z: 2 * around * 1.01 },
      yaw: 0,
      surface: 'shell',
      ink: glow(0.55),
    });
  return { nodes, draws };
}
