import type { Locale } from '#content/locales/locale.ts';
import type { BannerLink, BannerSpec } from '../../../ui/banner.ts';

/** Where the lobby reads its banner slides. The file ships beside the page, outside the bundle. */
export const BANNERS_URL = './banners.json';

export interface BannerDeck {
  readonly intervalMs: number;
  readonly banners: readonly BannerSpec[];
}

const DEFAULT_INTERVAL_MS = 6000;
const MIN_INTERVAL_MS = 2000;
const variants = ['raised', 'primary', 'go'] as const;
const layouts = ['center', 'feature', 'art'] as const;

type Fields = Readonly<Record<string, unknown>>;
const fields = (value: unknown): Fields | null =>
  typeof value === 'object' && value !== null ? (value as Fields) : null;

/** Words written once for every language, or as `{ "ko": …, "en": … }`. */
function words(value: unknown, locale: Locale) {
  if (typeof value === 'string') return value;
  const byLocale = fields(value);
  const chosen = byLocale?.[locale] ?? byLocale?.ko ?? byLocale?.en;
  return typeof chosen === 'string' ? chosen : '';
}

function readLink(value: unknown, locale: Locale): BannerLink | undefined {
  const link = fields(value);
  const href = link?.href;
  const label = words(link?.label, locale);
  if (typeof href !== 'string' || !label) return undefined;
  const external = href.startsWith('https://');
  if (!external && !href.startsWith('#/')) return undefined;
  const variant = variants.find((name) => name === link?.variant) ?? 'raised';
  return { href, label, external, variant };
}

function readBanner(value: unknown, locale: Locale): BannerSpec | null {
  const banner = fields(value);
  const image = banner?.image;
  const title = words(banner?.title, locale);
  if (typeof image !== 'string' || !image.startsWith('./assets/') || !title) return null;
  return {
    layout: layouts.find((name) => name === banner?.layout) ?? 'feature',
    image,
    imageAlt: words(banner?.imageAlt, locale),
    title,
    text: words(banner?.text, locale),
    link: readLink(banner?.link, locale),
  };
}

/**
 * The slides in a banner file, in the reader's language and the file's order. An entry without
 * art or a title is left out, so one bad entry does not take the banner down.
 */
export function readBannerDeck(data: unknown, locale: Locale): BannerDeck {
  const deck = fields(data);
  const list: unknown[] = Array.isArray(deck?.banners) ? deck.banners : [];
  const interval = deck?.intervalMs;
  return {
    intervalMs:
      typeof interval === 'number' && Number.isFinite(interval)
        ? interval <= 0
          ? 0
          : Math.max(MIN_INTERVAL_MS, interval)
        : DEFAULT_INTERVAL_MS,
    banners: list.flatMap((entry) => readBanner(entry, locale) ?? []),
  };
}
