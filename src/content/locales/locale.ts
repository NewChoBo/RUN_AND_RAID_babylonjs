import { createInstance } from 'i18next';
import {
  translationResources,
  type TranslationKey,
  type TranslationNamespace,
} from './resources.ts';

export type Locale = 'en' | 'ko';
export const DEFAULT_LOCALE: Locale = 'ko';
let locale: Locale = DEFAULT_LOCALE;

const messages = createInstance();
void messages.init({
  lng: DEFAULT_LOCALE,
  fallbackLng: 'en',
  supportedLngs: ['ko', 'en'],
  ns: Object.keys(translationResources.en),
  resources: translationResources,
  initAsync: false,
  keySeparator: false,
  nsSeparator: false,
  returnEmptyString: false,
  interpolation: { prefix: '{', suffix: '}', escapeValue: false },
  missingInterpolationHandler: (_text, match) => match[0] ?? '',
});

export function resolveLocale(value: string | null | undefined): Locale {
  try {
    if (value && new Intl.Locale(value).language === 'en') return 'en';
  } catch {
    /* Invalid or unsupported preferences use the default UI language. */
  }
  return DEFAULT_LOCALE;
}

export const getLocale = (): Locale => locale;
export function setLocale(value: Locale): void {
  locale = value;
}

export type MessageArguments = Readonly<Record<string, string | number>>;

export function translate<N extends TranslationNamespace>(
  namespace: N,
  key: TranslationKey<NoInfer<N>>,
  args?: MessageArguments,
): string;
export function translate(
  namespace: TranslationNamespace,
  key: string,
  args: MessageArguments,
  defaultValue: string,
): string;
export function translate(
  namespace: TranslationNamespace,
  key: string,
  args: MessageArguments = {},
  defaultValue?: string,
): string {
  return messages.t(key, {
    lng: locale,
    ns: namespace,
    defaultValue,
    replace: args,
    nest: false,
  });
}
