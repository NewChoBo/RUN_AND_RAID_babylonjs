import type { LabelDraw } from '../contract/frame.ts';
import type { Vec3 } from '../vec3.ts';

/**
 * The canvas a label is painted on, in pixels, and the pixels of one line. A label of up to five
 * lines fits; wider or taller words are cut off at the canvas edge.
 */
export const labelCanvas = { width: 512, height: 256, line: 48 } as const;
/** How far above the bottom of its line box a line's letters stand, in pixels. */
const baseline = 12;
/** The letters' size and their outline's width, in pixels. */
const fontPixels = 38;
const outlinePixels = 8;
/** The gap between the spans of a line, in pixels. */
const gapPixels = 26;

interface LabelContext {
  font: string;
  lineWidth: number;
  lineJoin: string;
  strokeStyle: unknown;
  fillStyle: unknown;
  clearRect(x: number, y: number, w: number, h: number): void;
  measureText(text: string): { width: number };
  strokeText(text: string, x: number, y: number): void;
  fillText(text: string, x: number, y: number): void;
}

/** The camera-facing quad a label's canvas is drawn on: its size and its middle, in metres. */
export function labelQuad({ anchor, size }: Pick<LabelDraw, 'anchor' | 'size'>): {
  width: number;
  height: number;
  center: Vec3;
} {
  const metre = size / labelCanvas.line;
  const height = labelCanvas.height * metre;
  return {
    width: labelCanvas.width * metre,
    height,
    center: { x: anchor.x, y: anchor.y + height / 2, z: anchor.z },
  };
}

const sameLines = (a: LabelDraw, b: LabelDraw) =>
  a.outline === b.outline &&
  a.lines.length === b.lines.length &&
  a.lines.every(
    (line, row) =>
      line.length === b.lines[row]!.length &&
      line.every(
        ({ text, color }, index) =>
          text === b.lines[row]![index]!.text && color === b.lines[row]![index]!.color,
      ),
  );

/**
 * Paint a label onto a 2D canvas of `labelCanvas` size, for drivers that show it as a textured
 * quad. Returns false when the label reads the same as the last one painted.
 */
export function labelPainter(ctx: LabelContext) {
  let previous: LabelDraw | undefined;
  return (label: LabelDraw) => {
    if (previous && sameLines(previous, label)) return false;
    previous = label;
    const { width, height, line } = labelCanvas;
    ctx.clearRect(0, 0, width, height);
    ctx.font = `700 ${fontPixels}px sans-serif`;
    ctx.lineWidth = outlinePixels;
    ctx.lineJoin = 'round';
    if (label.outline) ctx.strokeStyle = label.outline;
    for (const [row, spans] of label.lines.entries()) {
      const across = spans.reduce((sum, { text }) => sum + ctx.measureText(text).width, 0);
      let x = (width - across - gapPixels * (spans.length - 1)) / 2;
      const y = height - baseline - row * line;
      for (const { text, color } of spans) {
        ctx.fillStyle = color;
        if (label.outline) ctx.strokeText(text, x, y);
        ctx.fillText(text, x, y);
        x += ctx.measureText(text).width + gapPixels;
      }
    }
    return true;
  };
}
