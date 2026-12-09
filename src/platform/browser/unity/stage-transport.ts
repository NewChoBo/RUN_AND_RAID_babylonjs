export interface UnityStageEvents {
  started(): void;
  models(json: string): void;
  failed(message: string): void;
}

export function supportsUnityPractice(hero: string, encounter: string) {
  return hero === 'hammer' && encounter === 'slime';
}

export interface UnityStageTransport {
  configure(json: string): void;
  draw(json: string): void;
  close(): Promise<void>;
}
