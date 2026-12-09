export interface UnityStageEvents {
  started(): void;
  models(json: string): void;
  failed(message: string): void;
}

/** Practice scenes the Unity player has models and motions for. */
const unityPracticeScenes: readonly Readonly<{ hero: string; encounter: string }>[] = [
  { hero: 'hammer', encounter: 'slime' },
];

export function supportsUnityPractice(hero: string, encounter: string) {
  return unityPracticeScenes.some((scene) => scene.hero === hero && scene.encounter === encounter);
}

export interface UnityStageTransport {
  configure(json: string): void;
  draw(json: string): void;
  close(): Promise<void>;
}
