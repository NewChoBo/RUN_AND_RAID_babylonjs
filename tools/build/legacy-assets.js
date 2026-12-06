import { log } from 'node:console';
import { constants, copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { argv } from 'node:process';

const packaged = 'assets/raid/';
const oldFolders = {
  'arena/environment/': 'assets/raid/environment/',
  'arena/textures/': 'assets/polyhaven/',
  'audio/effects/': 'assets/audio/',
  'audio/music/': 'assets/audio/music/',
  'combat-feedback/particles/': 'assets/raid/',
  'combat-feedback/status-icons/': 'assets/raid/status-icons/',
  'draft/gear-icons/': 'assets/raid/gear-icons/',
};
const characterFolders = new Set([
  'illustrations',
  'pick-faces',
  'portraits',
  'skill-icons',
  'skin-previews',
  'turrets',
]);

function legacyPath(file) {
  if (file.startsWith('assets/chapters/ink/'))
    return file.replace('assets/chapters/ink/', 'assets/chapter-art/');
  if (file.startsWith('assets/chapters/citadel/'))
    return file.replace('assets/chapters/citadel/', 'assets/citadel/');
  const heroRecording = /^assets\/heroes\/[a-z]+\/audio\/([^/]+\.mp3)$/.exec(file);
  if (heroRecording) return 'assets/raid/audio/recordings/' + heroRecording[1];
  if (!file.startsWith(packaged)) return;
  const route = file.slice(packaged.length);
  for (const [prefix, legacy] of Object.entries(oldFolders))
    if (route.startsWith(prefix)) return legacy + route.slice(prefix.length);
  if (!route.startsWith('characters/')) return;
  const [, , folder, ...name] = route.split('/');
  if (folder === 'models')
    return name[0] === 'fallback' ? 'assets/raid/' + name[1] : 'assets/fighters/' + name.join('/');
  if (characterFolders.has(folder)) return 'assets/raid/' + folder + '/' + name.join('/');
}

const root = resolve(argv[2] ?? 'dist');
let copied = 0;
for (const file of readdirSync(join(root, 'assets'), { recursive: true, withFileTypes: true })) {
  if (!file.isFile()) continue;
  const source = join(file.parentPath, file.name);
  const legacy = legacyPath(relative(root, source).split(sep).join('/'));
  if (!legacy) continue;
  const destination = join(root, legacy);
  mkdirSync(dirname(destination), { recursive: true });
  try {
    copyFileSync(source, destination, constants.COPYFILE_EXCL);
    copied++;
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
}
log(`Added ${copied} previous asset URLs.`);
