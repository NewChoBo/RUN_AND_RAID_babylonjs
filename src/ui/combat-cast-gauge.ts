import './styles/combat-cast-gauge.css';
import { element } from './elements.ts';

export interface CombatCast<Skill> {
  readonly skill: Skill;
  /** How far along the cast is, from 0 to 1. */
  readonly fraction: number;
  /** Seconds until the skill is released. */
  readonly remainingSeconds: number;
}

/** The bar is set right again once it is this far from the reported cast. */
const resyncMs = 70;

/**
 * The cast gauge of a combat HUD: the icon of the skill being cast and a bar that fills until it
 * is released. `paintIcon` puts the skill's picture on the image when the skill changes.
 */
export function createCombatCastGauge<Skill>(
  parent: HTMLElement,
  label: string,
  paintIcon: (image: HTMLImageElement, skill: Skill) => void,
) {
  const root = element('div', parent);
  root.className = 'combat-cast-gauge';
  root.hidden = true;
  root.setAttribute('role', 'progressbar');
  root.setAttribute('aria-label', label);
  root.setAttribute('aria-valuemin', '0');
  root.setAttribute('aria-valuemax', '100');
  root.setAttribute('aria-valuenow', '0');
  const icon = element('img', root);
  icon.alt = '';
  const track = element('div', root);
  track.className = 'combat-cast-track';
  const fill = element('div', track);
  fill.className = 'combat-cast-fill';
  let shown: Skill | undefined;
  let filling: Animation | undefined;
  let endsAt = 0;
  return {
    /** Show the cast in progress, or hide the gauge when there is none. */
    update(cast: CombatCast<Skill> | undefined) {
      if (!cast) {
        if (root.hidden) return;
        root.hidden = true;
        filling?.cancel();
        filling = undefined;
        shown = undefined;
        return;
      }
      if (cast.skill !== shown) {
        shown = cast.skill;
        paintIcon(icon, cast.skill);
      }
      const fraction = Math.min(1, Math.max(0, cast.fraction));
      root.setAttribute('aria-valuenow', String(Math.round(100 * fraction)));
      // The match reports the cast in ticks and a HUD may read it less often still, so the bar
      // runs on its own to the release and is only set right when it has drifted.
      const ends = performance.now() + 1000 * cast.remainingSeconds;
      if (!filling || Math.abs(ends - endsAt) > resyncMs) {
        filling?.cancel();
        endsAt = ends;
        filling = fill.animate([{ transform: `scaleX(${fraction})` }, { transform: 'scaleX(1)' }], {
          duration: Math.max(1, 1000 * cast.remainingSeconds),
          easing: 'linear',
          fill: 'forwards',
        });
      }
      if (root.hidden) root.hidden = false;
    },
  };
}
