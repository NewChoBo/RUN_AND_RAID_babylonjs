import { loadHeroes } from '../src/game/heroes/hero-catalog.ts';
import { HERO_IDS } from '../src/game/heroes/hero-id.ts';

await loadHeroes(HERO_IDS);
