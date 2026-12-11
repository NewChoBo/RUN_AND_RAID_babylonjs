/** What Unity says over a bridge: who it is, what it loaded, or that it failed. */
export interface UnityStageEvents {
  /** A `Hello` message, once the player is ready for a stage. */
  hello(json: string): void;
  /** A `Report` message, one for each `stage` or `models` message, in order. */
  report(json: string): void;
  failed(message: string): void;
}

/** The wire messages the page sends to Unity, by what each carries. */
export type UnityStageMessage = 'stage' | 'models' | 'frame' | 'options';

export interface UnityStageTransport {
  send(kind: UnityStageMessage, json: string): void;
  close(): Promise<void>;
}

/** Practice scenes the Unity player has models for. */
const unityPracticeScenes: readonly Readonly<{ hero: string; encounter: string }>[] = [
  { hero: 'hammer', encounter: 'slime' },
];

export function supportsUnityPractice(hero: string, encounter: string) {
  return unityPracticeScenes.some((scene) => scene.hero === hero && scene.encounter === encounter);
}
