const installed = import.meta.glob<{ file: string }>('../local/ready-heroes/*.json', {
  eager: true,
  import: 'default',
});

/** The baked model registered for `hero` on this machine, by tools/assets/activate.py. */
export const installedHeroModel = (hero: string) =>
  installed['../local/ready-heroes/' + hero + '.json'];
