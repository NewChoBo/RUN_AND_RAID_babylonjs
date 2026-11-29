import entries from './draft-catalog.json' with { type: 'json' };
import { frozeAssets } from '../../features/raid/characters/froze/assets.ts';

export const draftCatalog = { ...entries, froze: frozeAssets.draft };
