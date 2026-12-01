import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const lobbyTemplates = {
  title: resolve('src/features/launch/title.html'),
  loading: resolve('src/features/raid/loading/loading.html'),
  'ui-icons': resolve('src/ui/templates/ui-icons.html'),
  toolbar: resolve('src/ui/templates/toolbar.html'),
  home: resolve('src/features/lobby/home/home.html'),
  shop: resolve('src/features/shop/shop.html'),
  'match-history': resolve('src/features/raid/replay/match-history.html'),
  ready: resolve('src/features/raid/lobby/ready.html'),
  'match-menu': resolve('src/features/raid/lobby/match-menu.html'),
  'asset-library': resolve('src/features/lobby/asset-library/asset-library.html'),
  settings: resolve('src/features/settings/settings.html'),
};
const templatePaths = new Set(Object.values(lobbyTemplates));

function expandTemplates(html, watchFile) {
  return html.replace(/<!-- ui: ([a-z0-9-]+) -->/g, (_, name) => {
    if (!Object.hasOwn(lobbyTemplates, name)) throw new Error('Unknown lobby fragment: ' + name);
    const file = lobbyTemplates[name];
    watchFile?.(file);
    // A fragment's leading UTF-8 BOM would create a text line once inserted in the body.
    return readFileSync(file, 'utf8').trim();
  });
}

export const lobbyHtml = {
  name: 'lobby-html',
  enforce: 'pre',
  // During builds, register each fragment as a dependency of the HTML entry.
  transform: {
    filter: { id: /[/\\]index\.html$/ },
    handler(html) {
      return expandTemplates(html, (file) => this.addWatchFile(file));
    },
  },
  transformIndexHtml: {
    order: 'pre',
    handler(html, { server }) {
      if (server) return expandTemplates(html);
    },
  },
  handleHotUpdate({ file, server }) {
    if (templatePaths.has(resolve(file))) {
      server.ws.send({ type: 'full-reload', path: '/index.html' });
      return [];
    }
  },
};
