import type { HeroDefinition } from './hero-definition.ts';
import { heroKit, type HeroId, type HeroKit } from './hero-id.ts';

const kitLoaders: { [K in HeroKit]: () => Promise<Record<K, HeroDefinition>> } = {
  hammer: () => import('./hammer/hammer.ts'),
  abyss: () => import('./abyss/abyss.ts'),
  longshot: () => import('./longshot/longshot.ts'),
  jade: () => import('./jade/jade.ts'),
  rend: () => import('./rend/rend.ts'),
  bastion: () => import('./bastion/bastion.ts'),
  rime: () => import('./rime/rime.ts'),
  rildin: () => import('./rildin/rildin.ts'),
  kaiken: () => import('./kaiken/kaiken.ts'),
  swift: () => import('./swift/swift.ts'),
  kali: () => import('./kali/kali.ts'),
  drizz: () => import('./drizz/drizz.ts'),
  alice: () => import('./alice/alice.ts'),
  flare: () => import('./flare/flare.ts'),
  froze: () => import('./froze/froze.ts'),
  theresa: () => import('./theresa/theresa.ts'),
  hof: () => import('./hof/hof.ts'),
  vallet: () => import('./vallet/vallet.ts'),
  freesia: () => import('./freesia/freesia.ts'),
  magnus: () => import('./magnus/magnus.ts'),
};

async function loadKit<K extends HeroKit>(kit: K) {
  return (await kitLoaders[kit]())[kit];
}

export async function loadHeroDefinition(hero: HeroId): Promise<HeroDefinition> {
  if (hero === 'dwight') return (await import('./abyss/abyss.ts')).archiveAbyss;
  const kit = heroKit(hero);
  const definition = await loadKit(kit);
  // Archive heroes keep their own locomotion when they borrow a combat kit.
  if (hero === kit || !definition.jump) return definition;
  const { jump: _, ...borrowed } = definition;
  return borrowed;
}
