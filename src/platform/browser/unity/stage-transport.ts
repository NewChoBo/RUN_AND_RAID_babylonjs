/** What Unity says over a bridge: who it is, what it loaded, where it posed bones, or that it failed. */
export interface UnityStageEvents {
  /** A `Hello` message, once the player is ready for a stage. */
  hello(json: string): void;
  /** A `Report` message, one for each `stage`, `models` or `warm` message, in order. */
  report(json: string): void;
  /** A `Poses` message, after a frame that asked for bones. */
  poses(json: string): void;
  failed(message: string): void;
}

/** The wire messages the page sends to Unity, by what each carries. */
export type UnityStageMessage = 'stage' | 'models' | 'warm' | 'frame' | 'options';

export interface UnityStageTransport {
  send(kind: UnityStageMessage, json: string): void;
  close(): Promise<void>;
}

/**
 * Practice encounters the Unity player draws, with any hero: the build carries every hero's
 * default model and the practice slime (engines/unity/setup.ps1). A map's placed models show as
 * stand-ins.
 */
const unityPracticeEncounters: readonly string[] = ['slime'];

export function supportsUnityPractice(_hero: string, encounter: string) {
  return unityPracticeEncounters.includes(encounter);
}
