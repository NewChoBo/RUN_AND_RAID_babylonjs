import type { HeroFxProfile } from './types.ts';

/** Turret kinds in the order of their installation slots. */
const turretKinds = ['gun', 'ice', 'thunder'] as const;
/** Skins that have turrets of their own. Any other outfit sets down the default turrets. */
const turretSkins = ['default', 'astronaut', 'western'] as const;

export const hofTurretModel = (skin: (typeof turretSkins)[number], slot: 0 | 1 | 2) =>
  './assets/raid/characters/hof/turrets/hof-' + skin + '-' + turretKinds[slot] + '.glb';

const turretHologram = { color: '#6fd8ff', opacity: 0.42 } as const;

export const hofFx = {
  tint: '#e9bf63',
  sprite: 'scorch_01',
  particles: 'heavy',
  basic: { weaponImpact: 'bullet' },
  attachment: {
    kind: 'jetExhaust',
    name: 'Hof jet exhaust',
    color: '#7bdcff',
    // The two nozzles under the backpack. The bone's -X runs down the hero's back; the
    // astronaut's pack hangs lower than the others.
    mount: {
      bone: 'Backbone',
      thrust: [-1, 0.06, 0],
      width: 0.2,
      length: 0.7,
      nozzles: {
        default: [
          [-0.223, 0, -0.232],
          [-0.223, 0, 0.232],
        ],
        western: [
          [-0.221, 0, -0.23],
          [-0.221, 0, 0.23],
        ],
        astronaut: [
          [-0.494, 0.04, -0.2],
          [-0.494, 0.04, 0.2],
        ],
      },
    },
  },
  // Each turret skill shows its turret as a hologram where it will stand.
  skills: {
    q: { weaponImpact: 'bullet', summonPreview: { ...turretHologram, model: 0 } },
    w: { summonPreview: { ...turretHologram, model: 1 } },
    e: { summonPreview: { ...turretHologram, model: 2 } },
  },
  effectModels: Object.fromEntries(
    turretSkins.map((skin) => [
      skin,
      ([0, 1, 2] as const).map((slot) => hofTurretModel(skin, slot)),
    ]),
  ),
} as const satisfies HeroFxProfile;
