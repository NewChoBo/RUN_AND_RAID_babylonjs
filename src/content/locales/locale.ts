import { createInstance } from 'i18next';

export type Locale = 'en' | 'ko';
export const DEFAULT_LOCALE: Locale = 'ko';
let locale: Locale = DEFAULT_LOCALE;

const messages = createInstance();
void messages.init({
  lng: DEFAULT_LOCALE,
  fallbackLng: 'en',
  supportedLngs: ['ko', 'en'],
  ns: [],
  resources: {},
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
type Translation<K extends string> = Readonly<Partial<Record<K, string>>>;

/** English defines the keys. Korean may omit a key or leave its translation empty. */
export function defineMessages<
  K extends string,
  T extends Translation<NoInfer<K>> = Translation<K>,
>(
  namespace: string,
  english: Readonly<Record<K, string>>,
  // Check extra keys even when a translation is imported from its own module.
  korean?: T & Record<Exclude<keyof T, K>, never>,
) {
  messages.addResourceBundle('en', namespace, english);
  if (korean) messages.addResourceBundle('ko', namespace, korean);
  return (key: K, args: MessageArguments = {}): string => {
    if (!Object.hasOwn(english, key)) throw new Error('Unknown message key: ' + key);
    return messages.t(key, {
      lng: locale,
      ns: namespace,
      defaultValue: english[key],
      replace: args,
      nest: false,
    });
  };
}
