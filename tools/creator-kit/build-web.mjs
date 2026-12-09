import { cp, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { URL } from 'node:url';

/** Install the prebuilt editor and its relative asset URLs into a static website. */
export async function copyEditor(destination) {
  await mkdir(destination, { recursive: true });
  for (const [source, target] of [
    ['runtime', 'editor'],
    ['assets', 'assets'],
  ]) {
    await cp(new URL('./' + source, import.meta.url), join(destination, target), {
      recursive: true,
    });
  }
}
