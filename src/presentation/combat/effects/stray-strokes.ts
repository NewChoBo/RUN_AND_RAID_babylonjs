import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { StrayStrokeStyle } from '#content/combat/hero-fx/types.ts';
import { easeOut, heldFade } from '@run-and-raid/engine-core/runtime/envelope.ts';
import { scattered } from './scatter.ts';

const segments = 3;

export interface StrayStroke {
  /**
   * Points from tail to head, relative to the centre of the burst. `along` is how far each is
   * along the whole stroke, 0 at the tail and 1 at the head.
   */
  readonly points: readonly (Vec3 & { readonly along: number })[];
  readonly opacity: number;
}

/**
 * The stray strokes of one burst `age` ticks after it began: where each lies around a circle of
 * `radius` and how strong it is. Nothing about them is even: they start at uneven angles, each
 * after its own delay, in three sizes, each bent its own way, and some are broken in two.
 * `turn` is the direction a spin flings them, 1 or -1.
 */
export function sampleStrayStrokes(
  style: StrayStrokeStyle,
  seed: number,
  radius: number,
  age: number,
  count = style.count,
  turn = 1,
): StrayStroke[] {
  const strokes: StrayStroke[] = [];
  if (age < 0 || age >= style.lifeTicks) return strokes;
  const [shortest, longest] = style.lengthInRadii;
  for (let index = 0; index < count; index++) {
    const { angle, size, delay: wait, end, spare } = scattered(seed, index, count);
    const delay = wait * style.lifeTicks;
    const life = style.lifeTicks * end - delay;
    const t = (age - delay) / life;
    if (t < 0 || t >= 1) continue;
    const length = radius * (shortest + (longest - shortest) * spare(0)) * size;
    // It leaves fast and slows, and its tail catches up with its head as it dies.
    const out = radius * (style.startInRadii + style.driftInRadii * easeOut(t));
    const from = t * t;
    const bend = style.twist * (2 * spare(1) - 1);
    let heading = angle + turn * style.lean * (Math.PI / 2);
    let x = Math.sin(angle) * out;
    let z = Math.cos(angle) * out;
    const climb = style.rise * length;
    const points: (Vec3 & { along: number })[] = [];
    for (let step = 0; step <= segments; step++) {
      const along = step / segments;
      if (along >= from) points.push({ x, y: style.height + climb * along, z, along });
      else if ((step + 1) / segments > from) {
        // The tail has eaten into this segment: start part of the way along it.
        const part = (from - along) * length;
        points.push({
          x: x + Math.sin(heading) * part,
          y: style.height + climb * from,
          z: z + Math.cos(heading) * part,
          along: from,
        });
      }
      x += (Math.sin(heading) * length) / segments;
      z += (Math.cos(heading) * length) / segments;
      heading += bend / segments;
    }
    if (points.length < 2) continue;
    const opacity = style.opacity * Math.min(1, t * 6) * heldFade(t, 1) * (0.6 + 0.4 * size);
    const broken = points.length === segments + 1 && spare(2) < style.breakChance;
    if (broken) {
      // A gap where the stroke skipped: drop its second segment and keep both sides.
      strokes.push({ points: points.slice(0, 2), opacity });
      strokes.push({ points: points.slice(2), opacity: opacity * 0.8 });
    } else strokes.push({ points, opacity });
  }
  return strokes;
}
