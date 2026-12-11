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
  turrets: {
    gun: 'Turret_Gun(?:\\.|$)',
    // Attack frame zero, measured from each GLB.
    muzzles: {
      default: [
        [0.65, 0.528],
        [0.656, 0.675],
        [0.654, 0.636],
      ],
      astronaut: [
        [0.644, 0.53],
        [0.649, 0.528],
        [0.65, 0.638],
      ],
      western: [
        [0.722, 0.629],
        [0.722, 0.63],
        [0.804, 0.754],
      ],
    },
    rings: ['#f5b54d', '#86deff', '#ff8253'],
    meterLift: 0.56,
    meterWidth: 1.04,
    meterThickness: 0.12,
    blast: { color: '#f5b54d', ticks: 12, opacity: 0.65 },
    flash: { colors: ['#fff5af', '#8ee6ff', '#fff5af'], radii: [0.24, 0.15] },
    tracer: { color: '#ffe78a', width: 0.075, length: 0.9 },
    shard: {
      color: '#8ee6ff',
      opacity: 0.52,
      radius: 0.24,
      light: '#8ae4ff',
      dust: '#c6f4ff',
      dustOpacity: 0.36,
    },
    current: { core: '#fff1d1', glow: '#ff651a', glowOpacity: 0.52, light: '#ffad49' },
  },
  effectModels: Object.fromEntries(
    turretSkins.map((skin) => [
      skin,
      ([0, 1, 2] as const).map((slot) => hofTurretModel(skin, slot)),
    ]),
  ),
} as const satisfies HeroFxProfile;
