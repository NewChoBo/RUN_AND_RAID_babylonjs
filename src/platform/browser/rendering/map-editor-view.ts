import type { MapPiece } from '#content/terrain/map-draft.ts';

export interface MapEditorView {
  show(pieces: readonly MapPiece[], selected?: string): void;
  hit(x: number, y: number): string | undefined;
  ground(x: number, y: number): { x: number; z: number } | undefined;
}

export async function openMapEditorView(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  modelFailed: () => void,
): Promise<MapEditorView> {
  const { createMapEditorView } = await import('../babylon/map-editor-view.ts');
  signal.throwIfAborted();
  return createMapEditorView(canvas, signal, modelFailed);
}
