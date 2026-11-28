// Face centers in the landscape illustrations, measured from the left edge.
// Shared group pictures have different subjects for each selectable runner.
const faceCenters: Record<string, Record<string, number>> = {
  hammer: { default: 65, royalguard: 38, warmachine: 35, doomguard: 56 },
  longshot: { default: 70, royalguard: 40, hitman: 27, thiefguild: 24 },
  flare: { default: 60, royalguard: 80, police: 47 },
  alice: { default: 69, wonderland: 36, dorothy: 39, bug: 76 },
  hof: { default: 57, astronaut: 37, western: 43 },
  kali: { default: 65, may: 58, nun: 58, nurse: 27, thiefguild: 73 },
  kaiken: { default: 30, suit: 68, sin: 73 },
  abyss: { default: 63, judgement: 58, fire: 50, death: 23 },
  froze: { default: 62, roadcat: 68, citygirl: 62 },
  magnus: { default: 61, oz: 66, armoredforces: 50 },
  swift: { default: 35, secretary: 64, musician: 38, bunny: 38 },
  rildin: { default: 50, rugged: 57 },
  jade: { default: 63, masterwizard: 55 },
  theresa: { default: 33, varlet: 67, retinue: 46 },
  drizz: { default: 50, demon: 58 },
  vallet: { default: 76, skin1: 40, navy: 24 },
  freesia: { default: 37, bee: 27 },
};

export function matchPortraitPosition(hero: string, skin = 'default') {
  // A card shows roughly one third of the artwork width. CSS aligns the given
  // fraction of both boxes, so offset the crop to put that face in the middle.
  const face = faceCenters[hero]?.[skin] ?? 50;
  return Math.min(100, Math.max(0, 1.5 * face - 25)) + '%';
}
