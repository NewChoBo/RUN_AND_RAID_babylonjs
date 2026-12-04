import type { ClipReport } from '../contract/report.ts';

/** Clip lengths by name, as a model's report lists them. A missing clip has no length. */
export function clipTable(clips: readonly ClipReport[] = []) {
  const seconds = new Map(clips.map((clip) => [clip.name, clip.seconds]));
  return {
    has: (name: string) => seconds.has(name),
    duration: (name: string) => seconds.get(name) ?? 0,
  };
}

export type ClipTable = ReturnType<typeof clipTable>;
