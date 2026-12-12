import type { Shape } from '@run-and-raid/engine-core/contract/frame.ts';
import type { ModelPaint, ModelPart } from '@run-and-raid/engine-core/contract/stage.ts';
import { heroFx } from '../../combat/hero-fx/catalog.ts';
import { frozeAssets } from '../froze/assets.ts';
import type { HeroKit } from '#game/heroes/hero-id.ts';

/**
 * What a hero's stand-in model wears when its file carries no weapons of its own: a cape in the
 * hero's colour and the gear of its kit, built from primitives on the rig's hand slots.
 */
type Gear = 'warhammer' | 'staff' | 'rapier' | 'saber' | 'quiver' | 'shieldBlade' | 'crystal';

const kits: Readonly<Record<HeroKit, { readonly cape: string; readonly gear?: Gear }>> = {
  flare: { cape: '#ff7544' },
  hof: { cape: '#e9bf63' },
  froze: { cape: frozeAssets.appearance.cape },
  magnus: { cape: '#eab251' },
  theresa: { cape: '#f0d168' },
  vallet: { cape: '#ea9a8c' },
  freesia: { cape: '#98efbc' },
  drizz: { cape: '#75394e' },
  alice: { cape: '#f0cb8b' },
  kali: { cape: '#713594' },
  rildin: { cape: '#a12f29' },
  kaiken: { cape: '#cfcedc', gear: 'saber' },
  swift: { cape: '#18525d', gear: 'rapier' },
  hammer: { cape: '#a64028', gear: 'warhammer' },
  abyss: { cape: '#693bad' },
  longshot: { cape: '#a57629', gear: 'quiver' },
  jade: { cape: '#168768', gear: 'staff' },
  rend: { cape: '#912f29' },
  bastion: { cape: '#395878', gear: 'shieldBlade' },
  rime: { cape: '#43829a', gear: 'crystal' },
};

/** How each metal of the gear shines when the metals setting polishes it. */
const metals = {
  steel: { specular: '#bfdbf0', power: 48 },
  bronze: { specular: '#f4cb8b', power: 38 },
  gem: { specular: '#faf3e6', power: 78 },
} as const;
type Metal = keyof typeof metals;

/** The meshes of a stand-in model that are its cape. */
const capeMesh = '_(?:Cape|Cloak)$';
/** How much of its colour the cape gives off, so it reads in shade. */
const capeGlow = 0.12;

/** The full width of an octahedron whose corners lie `reach` from its centre. */
const octahedron = (reach: number) => 2 * Math.SQRT2 * reach;

function part(
  bone: string,
  shape: Shape,
  [x, y, z]: readonly [number, number, number],
  [width, height, depth]: readonly [number, number, number],
  color: string,
  { roll = 0, glow = 0, metal }: { roll?: number; glow?: number; metal?: Metal } = {},
): ModelPart {
  return {
    bone,
    shape,
    center: { x, y, z },
    size: { x: width, y: height, z: depth },
    yaw: 0,
    ...(roll && { roll }),
    color,
    ...(glow && { glow }),
    ...(metal && { metal: metals[metal] }),
  };
}

const hand = 'handslot.r';
const offHand = 'handslot.l';

/** A blade and its guard in the right hand: a slim rapier or a flat, curved saber. */
function blade(rapier: boolean): ModelPart[] {
  const width = rapier ? 0.072 : 0.18;
  const guard = rapier ? 0.31 : 0.25;
  return [
    part(hand, 'cone', [0, 0.79, 0], [width, 1.35, width * (rapier ? 1 : 0.34)], '#dce5ec', {
      roll: rapier ? 0 : -0.065,
      glow: 0.28,
      metal: 'steel',
    }),
    part(
      hand,
      'sphere',
      [0, 0.12, 0],
      [guard, guard * (rapier ? 0.54 : 0.2), guard],
      rapier ? '#d5a645' : '#515267',
      { metal: rapier ? 'bronze' : 'steel' },
    ),
  ];
}

/** A leather bolt case across the back, three fletched bolts standing out of it. */
function quiver(): ModelPart[] {
  const back = 'Rogue_Cape';
  const [x, y, z, turn] = [0, -0.49, -0.43, -0.48];
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  return [
    part(back, 'cylinder', [x, y, z], [0.235, 0.92, 0.235], '#69462f', { roll: turn }),
    ...[-0.08, 0, 0.08].map((across) => {
      const up = 0.52 + across * 0.5;
      return part(
        back,
        'cone',
        [x + across * cos - up * sin, y + across * sin + up * cos, z - 0.04],
        [0.075, 0.36, 0.075],
        '#e5e1bd',
        // Fletching up: the cone's point goes into the case.
        { roll: turn + Math.PI },
      );
    }),
  ];
}

/** A wooden haft in the right hand under a banded hammer head or a jade blossom. */
function hafted(gear: 'warhammer' | 'staff', tint: string): ModelPart[] {
  const iron = '#4d566a';
  const inlay = { glow: 0.5, metal: gear === 'staff' ? 'gem' : 'bronze' } as const;
  const haft = part(hand, 'cylinder', [0, 0.25, 0], [0.11, 1.54, 0.11], '#684129');
  if (gear === 'warhammer')
    return [
      haft,
      part(hand, 'box', [0, 0.96, 0], [0.93, 0.46, 0.44], iron, { metal: 'steel' }),
      ...[-0.38, 0, 0.38].map((x) =>
        part(hand, 'box', [x, 0.96, 0], [0.1, 0.49, 0.47], tint, inlay),
      ),
    ];
  const [bud, leaf] = [octahedron(0.24), octahedron(0.16)];
  return [
    haft,
    part(hand, 'octahedron', [0, 1.24, 0], [bud, bud * 1.45, bud], tint, inlay),
    ...[-1, 1].map((side) =>
      part(
        hand,
        'octahedron',
        [0.17 * side, 1.07, 0],
        [leaf * 0.55, leaf * 1.6, leaf * 0.7],
        iron,
        {
          roll: -0.5 * side,
          metal: 'steel',
        },
      ),
    ),
  ];
}

/** A relic in the right hand, a tomb blade with a bronze shield or a floating rime crystal. */
function relic(gear: 'shieldBlade' | 'crystal', tint: string): ModelPart[] {
  if (gear === 'crystal') {
    const crystal = octahedron(0.29);
    return [
      part(hand, 'octahedron', [0, 0.52, 0], [crystal, crystal, crystal], tint, {
        glow: 0.4,
        metal: 'gem',
      }),
    ];
  }
  return [
    part(hand, 'box', [0, 0.52, 0], [0.25, 1.4, 0.09], tint, { glow: 0.4, metal: 'steel' }),
    part(offHand, 'cylinder', [0, 0, 0], [0.92, 0.13, 0.92], '#b5996d', {
      roll: Math.PI / 2,
      metal: 'bronze',
    }),
  ];
}

function gearParts(gear: Gear | undefined, tint: string): ModelPart[] {
  switch (gear) {
    case 'rapier':
    case 'saber':
      return blade(gear === 'rapier');
    case 'quiver':
      return quiver();
    case 'warhammer':
    case 'staff':
      return hafted(gear, tint);
    case 'shieldBlade':
    case 'crystal':
      return relic(gear, tint);
    default:
      return [];
  }
}

/** The cape and gear a stand-in model of a hero kit wears, as parts and paints of its model. */
export function standInEquipment(kit: HeroKit): {
  readonly parts: readonly ModelPart[];
  readonly paints: readonly ModelPaint[];
} {
  const { cape, gear } = kits[kit];
  return {
    parts: gearParts(gear, heroFx(kit).tint),
    paints: [{ mesh: capeMesh, color: cape, glow: capeGlow }],
  };
}
