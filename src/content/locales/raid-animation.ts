import { defineMessages } from './locale.ts';
import { koRaidAnimationMessages } from './ko/raid-animation.ts';
import { characterAnimationId } from '#content/characters/catalogs/character-assets.ts';

const messages = {
  idle: 'Idle',
  run: 'Run',
  walk: 'Walk',
  jump: 'Jump',
  death: 'Death',
  basic: 'Basic attack',
  pulse: 'Q skill',
  bolt: 'W skill',
  field: 'E skill',
  fury: 'R skill',
  airJump: 'Air jump',
  jetRise: 'Jet ascent',
  jetFall: 'Jet descent',
  orbLoop: 'Orb sustain',
  fullMoonEnd: 'Full moon finisher',
  shieldCharge: 'Shield charge',
  shieldRun: 'Shield run',
  shieldBasic: 'Shield basic attack',
  shieldJump: 'Shield jump',
  slash2: 'Combo slash 2',
  slash3: 'Combo slash 3',
  slash4: 'Combo slash 4',
};

const animationText = defineMessages(messages, koRaidAnimationMessages);

export function raidAnimationLabel(clipId: string) {
  const name = characterAnimationId(clipId);
  return Object.hasOwn(messages, name) ? animationText(name as keyof typeof messages) : clipId;
}
