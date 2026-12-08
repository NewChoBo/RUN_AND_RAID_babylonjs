import { editorStage, type EditorFrame } from '#presentation/terrain/editor-scene.ts';

export type MapEditorStage = typeof editorStage;
export type MapEditorPiece = EditorFrame['pieces'][number];

export interface MapEditorView {
  zoom(factor: number): void;
  pan(dx: number, dy: number): void;
  fit(): void;
  show(frame: EditorFrame): void;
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
  return createMapEditorView(canvas, signal, modelFailed, editorStage);
}
