import { copyFile, mkdir } from 'node:fs/promises';
import { constants } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { copyEditor } from '@run-and-raid/gate-editor/build';

const file = (name) => new URL(name, import.meta.url);
try {
  await copyFile(
    new URL(import.meta.resolve('@run-and-raid/gate-editor/gate-break.json')),
    file('project.json'),
    constants.COPYFILE_EXCL,
  );
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
}
await mkdir(file('dist/'), { recursive: true });
await copyEditor(fileURLToPath(file('dist/')));
for (const name of ['index.html', 'game.js', 'rules.js', 'project.json']) {
  await copyFile(file(name), file('dist/' + name));
}
