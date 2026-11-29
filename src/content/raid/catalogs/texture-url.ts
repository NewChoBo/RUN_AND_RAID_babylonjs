/** Public textures keep stable paths relative to the game document on Pages. */
export const arenaTexture = (file: string) => `./assets/raid/arena/textures/${file}`;
export const arenaEnvironment = (file: string) => `./assets/raid/arena/environment/${file}`;
export const characterMaterialTexture = (hero: string, file: string) =>
  `./assets/raid/characters/${hero}/materials/${file}`;
