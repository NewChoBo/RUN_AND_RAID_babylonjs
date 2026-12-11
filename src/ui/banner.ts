import { element, uiButtonClass } from './elements.ts';
import { uiIcon } from './icons.ts';

/** The one link a banner carries. */
export interface BannerLink {
  /** A route inside the app (`#/ready`) or an outside page, which opens in a new tab. */
  readonly href: string;
  readonly label: string;
  readonly external: boolean;
  /** The button colour of a feature banner's link. The corner link of the others ignores it. */
  readonly variant: 'raised' | 'primary' | 'go';
}

/**
 * The standard banner. Every banner on any screen is this shape, already in the reader's
 * language; `uiBanner` draws it with the classes of `styles/banner.css`.
 */
export interface BannerSpec {
  /**
   * `center` puts the words over the art, `feature` keeps them left and fades the art in, and
   * `art` shows the picture alone with its title as a caption in the corner.
   */
  readonly layout: 'center' | 'feature' | 'art';
  readonly image: string;
  /** Empty when the art only decorates the words beside it. */
  readonly imageAlt: string;
  readonly title: string;
  /** One line under the title. Empty leaves it out. */
  readonly text: string;
  readonly link?: BannerLink;
}

export interface BannerOptions {
  /** The heading level of the title. Defaults to `h2`. */
  heading?: 'h1' | 'h2' | 'h3';
  /** Load the art only when the banner is about to be seen, for one that starts out of view. */
  lazy?: boolean;
}

export function uiBanner(spec: BannerSpec, { heading = 'h2', lazy = false }: BannerOptions = {}) {
  const banner = document.createElement('div');
  banner.className = 'ui-banner ui-banner--' + spec.layout;
  const art = element('img', banner);
  art.className = 'ui-banner-art';
  art.alt = spec.imageAlt;
  if (lazy) art.loading = 'lazy';
  art.src = spec.image;
  element(heading, banner, spec.title).className = 'ui-banner-title';
  if (spec.text) element('small', banner, spec.text).className = 'ui-banner-text';
  if (spec.link) {
    const link = element('a', banner);
    link.className =
      spec.layout === 'feature' ? uiButtonClass(spec.link.variant) : 'ui-banner-corner-link';
    link.href = spec.link.href;
    element('span', link, spec.link.label);
    if (spec.link.external) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.append(uiIcon('external'));
    }
  }
  return banner;
}
