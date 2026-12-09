import { skillFxDirectory } from '#content/combat/asset-paths.ts';
import { ko } from '#content/locales/ko.ts';
import { ORIGINAL_HERO_IDS } from '#game/raid/heroes/hero-id.ts';
import { element, uiButton } from '../../../ui/elements.ts';
import originals from './original-scenes.json' with { type: 'json' };

export type Hero = (typeof ORIGINAL_HERO_IDS)[number];
export type OriginalScene = {
  video: string | null;
  sourceUrl?: string;
  archivedFile?: string | null;
  start: number;
  duration: number;
  note: string;
  perspective?: { hero: string; relation: string };
};

export const scenes: Partial<Record<string, OriginalScene>> = originals;
export const slots = [
  ['Q', 'Pulse', 'magnusCharge'],
  ['W', 'Bolt', 'magnusTaunt'],
  ['E', 'Field', 'magnusCry'],
  ['R', 'Fury', 'magnusBattle'],
] as const;

export const assetRoot = import.meta.env.BASE_URL + skillFxDirectory;
export const revivalGifRevision = 'babylon-v95-20261205';
export const sceneId = (hero: Hero, key: string, shield: boolean) =>
  hero + (shield ? '-shield-' : '-') + key.toLowerCase();
export const timestamp = (time: number) =>
  Math.floor(time / 60) + ':' + (time % 60).toFixed(2).padStart(5, '0');
export function perspectiveLabel(source: OriginalScene) {
  if (!source.perspective) return;
  const { hero, relation } = source.perspective;
  const viewer = ORIGINAL_HERO_IDS.find((id) => id === hero);
  if (!viewer || (relation !== 'ally' && relation !== 'enemy')) return;
  return `${relation === 'ally' ? '아군' : '상대'} ${ko.combat[viewer]} 시점`;
}

export function originalLink(
  parent: HTMLElement,
  source: { video: string | null; sourceUrl?: string; start: number },
) {
  const link = element('a', parent, '원본 ' + timestamp(source.start));
  link.href =
    source.sourceUrl ??
    `https://www.youtube.com/watch?v=${source.video}&t=${Math.floor(source.start)}s`;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
}

export function evidenceFrame(
  figure: HTMLElement,
  { url, alt, error, enlarge }: { url: string; alt: string; error: string; enlarge?: () => void },
) {
  const frame = enlarge ? uiButton('', { action: enlarge }) : document.createElement('div');
  frame.classList.add('fx-review-frame', 'ui-surface', 'ui-surface--recessed');
  if (frame instanceof HTMLButtonElement) {
    frame.setAttribute('aria-label', alt + ' 확대');
    frame.setAttribute('aria-haspopup', 'dialog');
  }
  const image = element('img', frame);
  image.alt = alt;
  image.decoding = 'async';
  if (enlarge) image.loading = 'lazy';
  image.onerror = () => {
    if (frame instanceof HTMLButtonElement) frame.disabled = true;
    frame.textContent = error;
  };
  image.src = url;
  figure.append(frame);
  return frame;
}
