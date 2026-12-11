import type { TrailDraw, TrailRow } from '@run-and-raid/engine-core/contract/frame.ts';
import type { BoneEdge } from '@run-and-raid/engine-core/contract/report.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { SpinTrailStyle } from '#content/combat/hero-fx/types.ts';

/** Where the stage posed a bone in the last presented frame, as `WeaponTrailHost.bonePoints`. */
type BonePoints = (node: number, bone: string, points: readonly Vec3[]) => Vec3[] | undefined;

const rows = 30;
const rampWidth = 32;
/** The band's first row stands this far in from the tip before it has swept anything. */
const headTaper = 0.12;

interface Sample {
  at: number;
  /** Bearing of the tip round the hero, unwrapped so a turn keeps adding up. */
  angle: number;
  /** The tip's distance from the hero's axis and its height above the feet. */
  radius: number;
  height: number;
}

const ramps = new WeakMap<SpinTrailStyle, NonNullable<TrailDraw['ramp']>>();
/** The colours across a band, as a ramp from its inner to its outer edge. */
function spinRamp(style: SpinTrailStyle) {
  let made = ramps.get(style);
  if (!made) {
    const { across } = style;
    const rgba = new Uint8Array(rampWidth * 4);
    for (let pixel = 0; pixel < rampWidth; pixel++) {
      const at = ((pixel + 0.5) / rampWidth) * (across.length - 1);
      const from = Math.min(across.length - 2, Math.floor(at));
      const t = at - from;
      const a = across[from]!,
        b = across[from + 1]!;
      for (let channel = 0; channel < 4; channel++)
        rgba[pixel * 4 + channel] = Math.round(
          255 * (a[channel]! + (b[channel]! - a[channel]!) * t),
        );
    }
    made = { key: 'spin ' + across.flat().join(','), width: rampWidth, rgba };
    ramps.set(style, made);
  }
  return made;
}

/**
 * The wide trail a spinning weapon sweeps round its hero, one trail draw per band. It keeps the
 * tip's bearing, reach and height round the hero, frame to frame, from where the stage posed the
 * weapon in the last presented frame; the bands follow the hero as it moves, and the broadest one
 * starts at the weapon the stage poses in the frame being drawn.
 */
export function createSpinTrail(
  style: SpinTrailStyle,
  node: number,
  bone: string,
  edge: BoneEdge,
  roughness: number,
) {
  const { bands, ticks, sweepLimit } = style;
  const history: Sample[] = Array.from({ length: ticks * 2 + 2 }, () => ({
    at: 0,
    angle: 0,
    radius: 0,
    height: 0,
  }));
  const local = [edge.inner, edge.tip];
  let count = 0;
  let lastSpin: unknown;
  /** The frame last built: the pose the stage reports next is that frame's. */
  let shown: { at: number; origin: Vec3 } | undefined;
  /** The posed weapon's length in metres, for the live first row. */
  let reach = 0;

  function reset() {
    count = 0;
    lastSpin = undefined;
    shown = undefined;
  }

  function record(bonePoints: BonePoints, posed: { at: number; origin: Vec3 }) {
    const points = bonePoints(node, bone, local);
    if (!points) return;
    const [inner, tip] = points as [Vec3, Vec3];
    reach = Math.hypot(tip.x - inner.x, tip.y - inner.y, tip.z - inner.z);
    const previous = history[0]!;
    if (count && posed.at - previous.at >= ticks) count = 0;
    const dx = tip.x - posed.origin.x,
      dz = tip.z - posed.origin.z;
    const heading = Math.atan2(dx, dz);
    const delta = heading - previous.angle;
    const angle = count ? previous.angle + Math.atan2(Math.sin(delta), Math.cos(delta)) : heading;
    // Keep the newest pose live; retain history at most every half combat tick.
    if (count <= 1 || previous.at - history[1]!.at >= 0.5 - 1e-6) {
      history.unshift(history.pop()!);
      count = Math.min(count + 1, history.length);
    }
    const head = history[0]!;
    head.at = posed.at;
    head.angle = angle;
    head.radius = Math.hypot(dx, dz);
    head.height = tip.y - posed.origin.y;
  }

  return {
    reset,
    /**
     * The bands of this frame. `spin` is the spin being kept up: another one starts over. `origin`
     * is where the hero's feet are drawn.
     */
    frame(bonePoints: BonePoints, spin: unknown, now: number, origin: Vec3): TrailDraw[] {
      if (spin !== lastSpin || (shown && now < shown.at)) reset();
      lastSpin = spin;
      const posed = shown;
      shown = { at: now, origin };
      if (posed && (!count || posed.at > history[0]!.at)) record(bonePoints, posed);
      if (count < 2) return [];
      // The bands are laid as at the newest recorded pose and carried to where the hero stands.
      const latest = history[0]!;
      const duration = Math.min(ticks, latest.at - history[count - 1]!.at);
      const laid = bands.map(() => [] as TrailRow[]);
      let k = 0;
      let visible = false;
      for (let row = 0; row < rows; row++) {
        const age = (duration * row) / (rows - 1);
        while (k < count - 2 && latest.at - history[k + 1]!.at < age) k++;
        const a = history[k]!,
          b = history[k + 1]!;
        const t = (age - (latest.at - a.at)) / (a.at - b.at);
        const pastAngle = a.angle + (b.angle - a.angle) * t;
        const swept = latest.angle - pastAngle;
        const sweep = Math.abs(swept);
        const strength = Math.min(1, Math.abs(a.angle - b.angle) / (a.at - b.at) / 0.5);
        const tail = Math.min(1, (duration - age) / 0.6);
        const fade =
          (1 - (0.52 * age) / ticks) *
          Math.min(1, Math.max(0, (sweepLimit - sweep) / 0.6)) *
          strength *
          tail;
        const radius = a.radius + (b.radius - a.radius) * t;
        const weaponY = a.height + (b.height - a.height) * t;
        const taper = Math.min(1, sweep * 2.4 + headTaper) * (1 - (0.42 * age) / duration);
        bands.forEach((band, index) => {
          const phase = pastAngle + Math.sign(swept) * Math.min(band.lag, sweep);
          const outer = radius * band.radius;
          const height = index ? Math.max(0.15, weaponY + band.height) : weaponY;
          const width = band.width * taper;
          const at = (r: number, y: number): Vec3 => ({
            x: origin.x + Math.sin(phase) * r,
            y: origin.y + y,
            z: origin.z + Math.cos(phase) * r,
          });
          laid[index]!.push({
            inner: at(outer - width, height - band.rise * taper),
            outer: at(outer, height),
            alpha: Math.max(0, fade * band.opacity),
            along: (style.brushTurns * phase) / (2 * Math.PI) + style.brushShift * index,
          });
        });
        visible ||= sweep > 0.08 && fade > 0.025;
      }
      if (!visible) return [];
      const ramp = spinRamp(style);
      return laid.map((bandRows, index) => {
        const first = bandRows[0]!;
        // The broadest band starts at the weapon as posed now: a short edge in from its tip.
        const share = reach ? Math.min(1, (bands[0]!.width * headTaper) / reach) : 0;
        const head = !index &&
          share && {
            socket: { node, bone },
            inner: {
              x: edge.tip.x + (edge.inner.x - edge.tip.x) * share,
              y: edge.tip.y + (edge.inner.y - edge.tip.y) * share,
              z: edge.tip.z + (edge.inner.z - edge.tip.z) * share,
            },
            outer: edge.tip,
            alpha: first.alpha,
            along: first.along,
          };
        return {
          kind: 'trail',
          rows: bandRows,
          ...(head && { head }),
          innerColor: '#ffffff',
          outerColor: '#ffffff',
          innerOpacity: 1,
          outerOpacity: 1,
          roughness,
          ramp,
        };
      });
    },
  };
}
