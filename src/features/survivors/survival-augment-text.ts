import { t } from '#content/locales/locale.ts';
import type { Augment } from '#game/survivors/run/augment.ts';

const capital = (id: string) => id[0]!.toUpperCase() + id.slice(1);

/** The numbers one level of an augment gives, for its description. */
function augmentValues({ effect }: Augment): { value: number; second?: number } {
  switch (effect.kind) {
    case 'stats': {
      const [first = 0] = Object.values(effect.stats);
      return { value: Math.abs(first) };
    }
    case 'modifiers': {
      const [first = 0, second] = Object.values(effect.modifiers);
      return { value: first, ...(second !== undefined && { second }) };
    }
    case 'run':
      return { value: effect.amount };
    case 'chain':
      return { value: effect.targets, second: Math.round(effect.share * 100) };
    case 'deathBlast':
      return { value: effect.radius };
    case 'aura':
      return { value: effect.everySeconds };
    case 'lightningWard':
      return { value: 0 };
  }
}

/** An augment's name and what one more level of it gives. */
export function augmentText(augment: Augment) {
  const key = 'augment' + capital(augment.id);
  return {
    name: t('survivors', key as 'augmentEdge', {}, augment.id),
    info: t('survivors', (key + 'Info') as 'augmentEdgeInfo', augmentValues(augment), ''),
  };
}
