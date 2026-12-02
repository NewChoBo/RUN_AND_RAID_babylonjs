import { en } from './en.ts';
import { ko } from './ko.ts';

export type TranslationNamespace = keyof typeof en;
export type TranslationKey<N extends TranslationNamespace> = keyof (typeof en)[N] & string;

export const translationResources = { en, ko } satisfies {
  en: typeof en;
  ko: { [N in TranslationNamespace]: Partial<Record<TranslationKey<N>, string>> };
};
