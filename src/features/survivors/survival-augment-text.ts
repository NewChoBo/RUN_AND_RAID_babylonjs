import { t } from '#content/locales/locale.ts';
import type { Augment } from '#game/survivors/run/augment.ts';
import type { HeroPower } from '#game/heroes/hero-power.ts';
import { heroKit, type HeroId } from '#game/heroes/hero-id.ts';
import type { UiIconName } from '../../ui/icons.ts';
import { kitSkillName } from '../combat/skill-names.ts';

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

/** A power's name, made of its skill and what it changes, and what one more level gives. */
export function powerText(hero: HeroId, power: HeroPower) {
  const change = power.change;
  const key = 'power' + capital(change.kind);
  const value = 'value' in change ? change.value : 0;
  const changed = t('survivors', key as 'powerPierce', {}, change.kind);
  return {
    // A power over every attack names only its change.
    name:
      power.slot === 'all' ? changed : `${kitSkillName(heroKit(hero), power.slot)} · ${changed}`,
    info: t('survivors', (key + 'Info') as 'powerPierceInfo', { value }, ''),
  };
}

/** The emblem on an augment's card. */
const augmentIcons: Readonly<Record<string, UiIconName>> = {
  edge: 'sword',
  hide: 'shield',
  haste: 'haste',
  focus: 'hourglass',
  stride: 'boot',
  leech: 'drop',
  pierce: 'pierce',
  magnet: 'magnet',
  scholar: 'book',
  mending: 'heart',
  fury: 'damage-fire',
  chain: 'damage-lightning',
  burst: 'damage-magic',
  aura: 'aura',
  ward: 'shield',
};

export const augmentIcon = (augment: Augment): UiIconName => augmentIcons[augment.id] ?? 'plus';
