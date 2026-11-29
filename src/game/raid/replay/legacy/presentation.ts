import type { HofTurretView } from '../../characters/hof/hof-turret-view.ts';
import type { HeroView } from '../../heroes/hero-definition.ts';
import { RAID_VIEW_MOTION, type RaidView, type RaidViewMotion } from '../../raid-view.ts';

type ArchiveWorkshop = Partial<Omit<HofTurretView, 'kind'>>;

/** Expose archived animation and installation state to the current renderer. */
export function attachLegacyPresentation(match: RaidView, motion: RaidViewMotion) {
  for (const runner of match.runners) {
    Object.defineProperty(runner, RAID_VIEW_MOTION, { value: motion, enumerable: true });
    const readView = Object.getOwnPropertyDescriptor(runner, 'heroView')!.get!;
    Object.defineProperty(runner, 'heroView', {
      get() {
        const view: HeroView & ArchiveWorkshop = readView.call(runner);
        if (view.turrets && !view.characterState) {
          const state: HofTurretView = {
            kind: 'hof',
            // The archive replaces its arrays on cast, replacement and knockout.
            get turrets() {
              return view.turrets ?? [];
            },
            get turretShots() {
              return view.turretShots ?? [];
            },
            get blasts() {
              return view.blasts ?? [];
            },
          };
          Object.defineProperty(view, 'characterState', { value: state, enumerable: true });
        }
        return view;
      },
    });
  }
}
