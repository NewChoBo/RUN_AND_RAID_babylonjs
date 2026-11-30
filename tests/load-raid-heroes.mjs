import { loadRaidHeroes } from '../src/game/raid/heroes/hero-catalog.ts';
import { HERO_IDS } from '../src/game/raid/heroes/hero-id.ts';

await loadRaidHeroes(HERO_IDS);
