import { english as animationEn } from './en/raid-animation.ts';
import { english as loadingEn } from './en/loading.ts';
import { english as raidEn } from './en/run-and-raid.ts';
import { english as startupEn } from './en/startup.ts';
import { english as survivorsEn } from './en/survivors.ts';
import { english as uiEn } from './en/ui.ts';
import { korean as animationKo } from './ko/raid-animation.ts';
import { korean as loadingKo } from './ko/loading.ts';
import { korean as raidKo } from './ko/run-and-raid.ts';
import { korean as startupKo } from './ko/startup.ts';
import { korean as survivorsKo } from './ko/survivors.ts';
import { korean as uiKo } from './ko/ui.ts';

const en = {
  animation: animationEn,
  loading: loadingEn,
  raid: raidEn,
  startup: startupEn,
  survivors: survivorsEn,
  ui: uiEn,
};

export type TranslationNamespace = keyof typeof en;
export type TranslationKey<N extends TranslationNamespace> = keyof (typeof en)[N] & string;

const ko = {
  animation: animationKo,
  loading: loadingKo,
  raid: raidKo,
  startup: startupKo,
  survivors: survivorsKo,
  ui: uiKo,
} satisfies { [N in TranslationNamespace]: Partial<Record<TranslationKey<N>, string>> };

export const translationResources = { en, ko };
