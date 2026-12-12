import { cpSync, createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { URL } from 'node:url';

// engines/unity builds the WebGL player here (setup.ps1 -BuildWeb). The app serves it at
// ./unity/survival/ in development and copies it into the deployment when it exists.
const buildDirectory = resolve('engines/unity/Builds/Web');
const publicPath = '/unity/survival/';
const types = {
  '.js': 'text/javascript',
  '.wasm': 'application/wasm',
  '.data': 'application/octet-stream',
  '.html': 'text/html',
  '.css': 'text/css',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
};

export const unityWeb = {
  name: 'unity-web',
  configureServer(server) {
    server.middlewares.use((request, response, next) => {
      const url = new URL(request.url ?? '/', 'http://localhost');
      const index = url.pathname.indexOf(publicPath);
      if (index < 0) return next();
      const file = resolve(
        buildDirectory,
        decodeURIComponent(url.pathname.slice(index + publicPath.length)),
      );
      if (!file.startsWith(buildDirectory + sep)) return next();
      // Answer for a missing build here: the app's fallback page would look like a loader.
      if (!existsSync(file) || !statSync(file).isFile()) {
        response.statusCode = 404;
        return response.end();
      }
      response.setHeader('Content-Type', types[extname(file)] ?? 'application/octet-stream');
      response.setHeader('Content-Length', statSync(file).size);
      if (request.method === 'HEAD') return response.end();
      createReadStream(file).pipe(response);
    });
  },
  writeBundle({ dir }) {
    if (!dir || !existsSync(join(buildDirectory, 'Build'))) return;
    cpSync(join(buildDirectory, 'Build'), join(dir, 'unity', 'survival', 'Build'), {
      recursive: true,
    });
    copyAssetList(join(buildDirectory, 'StreamingAssets'), dir);
  },
};

// The files the Unity stage carries (setup.ps1 bakes them), which the page reads to know which
// stages Unity can draw. The Windows player shows the app from its own folder, so its copy of
// the app gets the list next to where the web player's would be.
const assetList = 'stage-assets.json';

function copyAssetList(from, dir) {
  const source = join(from, assetList);
  if (existsSync(source))
    cpSync(source, join(dir, 'unity', 'survival', 'StreamingAssets', assetList));
}

export const unityDesktopAssets = {
  name: 'unity-desktop-assets',
  writeBundle({ dir }) {
    if (dir) copyAssetList(resolve('engines/unity/Assets/StreamingAssets'), dir);
  },
};
