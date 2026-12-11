// Bake the raid course scenery into GLB models under public/assets/raid/arena/, beside the
// textures they link: Babylon's loader refuses a texture address that climbs out of the folder.
//
//   npx -y -p playwright node tools/assets/bake-raid-arena.mjs [arena|wagon]
//
// With `arena` or `wagon`, only the scenery or only the siege wagon's parts are baked. The
// scenery is built by tools/assets/raid-arena/arena-pieces.ts and the wagon by wagon-pieces.ts in
// a browser page and exported with the Babylon glTF serializer. Change a builder and bake again.
import { Buffer } from 'node:buffer';
import console from 'node:console';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, delimiter, join, posix, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL, URL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const out = resolve(root, 'public/assets/raid/arena');

/**
 * The serializer flips the pixels of the copy it embeds instead of the texture coordinates, so a
 * primitive that samples a linked original flips its coordinates to match.
 */
function flipLinkedCoordinates(json, bin, linked) {
  const flipped = new Set();
  for (const mesh of json.meshes ?? [])
    for (const primitive of mesh.primitives) {
      const material = json.materials?.[primitive.material];
      if (!material) continue;
      const infos = [
        material.pbrMetallicRoughness?.baseColorTexture,
        material.pbrMetallicRoughness?.metallicRoughnessTexture,
        material.normalTexture,
        material.occlusionTexture,
        material.emissiveTexture,
      ].filter((info) => info && linked.has(info.index));
      for (const info of infos) {
        const accessor = primitive.attributes[`TEXCOORD_${info.texCoord ?? 0}`];
        if (accessor === undefined || flipped.has(accessor)) continue;
        flipped.add(accessor);
        const { bufferView, byteOffset = 0, count, componentType } = json.accessors[accessor];
        if (componentType !== 5126) throw new Error('Texture coordinates are not floats');
        const view = json.bufferViews[bufferView];
        const stride = view.byteStride ?? 8;
        const start = (view.byteOffset ?? 0) + byteOffset;
        for (let i = 0; i < count; i++) {
          const at = start + i * stride + 4;
          bin.writeFloatLE(1 - bin.readFloatLE(at), at);
        }
        const bounds = json.accessors[accessor];
        if (bounds.min && bounds.max)
          [bounds.min[1], bounds.max[1]] = [1 - bounds.max[1], 1 - bounds.min[1]];
      }
    }
}

/**
 * The exporter turns a StandardMaterial into metallic-roughness from its specular power, dims its
 * diffuse colour to make room for the specular, and keeps the emissive colour of an unlit one. The
 * arena's stone keeps its whole colour, stone with almost no specular is rough, and an unlit
 * surface shows its emissive texture, or its own texture, at full strength.
 */
function settleMaterials(json, colors) {
  for (const material of json.materials ?? []) {
    const pbr = (material.pbrMetallicRoughness ??= {});
    if (!material.extensions?.KHR_materials_unlit) {
      const source = colors[material.name];
      if (!source) continue;
      pbr.baseColorFactor = [...source.diffuse, pbr.baseColorFactor?.[3] ?? 1];
      if (source.matte) pbr.roughnessFactor = 0.9;
      continue;
    }
    pbr.baseColorTexture ??= material.emissiveTexture;
    pbr.baseColorFactor = [1, 1, 1, pbr.baseColorFactor?.[3] ?? 1];
    delete material.emissiveTexture;
    delete material.emissiveFactor;
  }
}

/**
 * Point every image the scenery loaded from a WebP file back at that file, through
 * EXT_texture_webp, instead of the PNG copy the serializer embedded. Models that share a texture
 * then share one download. The binary chunk keeps only what the model still uses.
 */
function linkWebpImages(glb, colors) {
  const jsonLength = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + jsonLength).toString('utf8'));
  const binStart = 20 + jsonLength + 8;
  const bin = Buffer.from(glb.subarray(binStart, binStart + glb.readUInt32LE(20 + jsonLength)));
  let linked = false;
  const linkedTextures = new Set();
  for (const [index, image] of (json.images ?? []).entries()) {
    const source = image.name?.replace(/^\.\//, '');
    if (!source?.endsWith('.webp')) continue;
    json.images[index] = {
      name: image.name,
      uri: posix.relative('assets/raid/arena', source),
      mimeType: 'image/webp',
    };
    for (const [textureIndex, texture] of (json.textures ?? []).entries())
      if (texture.source === index) {
        linkedTextures.add(textureIndex);
        delete texture.source;
        texture.extensions = { EXT_texture_webp: { source: index } };
      }
    linked = true;
  }
  flipLinkedCoordinates(json, bin, linkedTextures);
  settleMaterials(json, colors);
  if (linked)
    for (const list of ['extensionsUsed', 'extensionsRequired'])
      json[list] = [...new Set([...(json[list] ?? []), 'EXT_texture_webp'])];
  // Repack the buffer views that accessors and embedded images still name.
  const used = new Set([
    ...(json.accessors ?? []).map((accessor) => accessor.bufferView),
    ...(json.images ?? []).map((image) => image.bufferView),
  ]);
  const views = [];
  const remap = new Map();
  const chunks = [];
  let offset = 0;
  for (const [index, view] of json.bufferViews.entries()) {
    if (!used.has(index)) continue;
    const data = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    const padding = (4 - (offset % 4)) % 4;
    if (padding) chunks.push(Buffer.alloc(padding));
    offset += padding;
    remap.set(index, views.length);
    views.push({ ...view, byteOffset: offset });
    chunks.push(data);
    offset += data.length;
  }
  for (const accessor of json.accessors ?? []) accessor.bufferView = remap.get(accessor.bufferView);
  for (const image of json.images ?? [])
    if (image.bufferView !== undefined) image.bufferView = remap.get(image.bufferView);
  json.bufferViews = views;
  json.buffers = [{ byteLength: offset }];
  const pad = (buffer, fill) =>
    Buffer.concat([buffer, Buffer.alloc((4 - (buffer.length % 4)) % 4, fill)]);
  const jsonChunk = pad(Buffer.from(JSON.stringify(json)), 0x20);
  const binChunk = pad(Buffer.concat(chunks), 0);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + binChunk.length, 8);
  const chunkHeader = (length, type) => {
    const buffer = Buffer.alloc(8);
    buffer.writeUInt32LE(length, 0);
    buffer.writeUInt32LE(type, 4);
    return buffer;
  };
  return Buffer.concat([
    header,
    chunkHeader(jsonChunk.length, 0x4e4f534a),
    jsonChunk,
    chunkHeader(binChunk.length, 0x004e4942),
    binChunk,
  ]);
}

async function loadPlaywright() {
  for (const name of ['playwright', 'playwright-core']) {
    try {
      return await import(name);
    } catch {
      // Not a dependency of this project; look at what npx put on PATH instead.
    }
  }
  for (const entry of (process.env.PATH ?? '').split(delimiter)) {
    const module = join(entry, '..', 'playwright', 'index.mjs');
    if (basename(entry) === '.bin' && existsSync(module)) return import(pathToFileURL(module).href);
  }
  throw new Error('Playwright was not found. Run this through npx -y -p playwright.');
}

process.chdir(root);
const { createServer } = await import('vite');
const server = await createServer({
  logLevel: 'warn',
  server: { port: 5323, strictPort: false, hmr: false },
});
await server.listen();
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'chrome' });
try {
  const page = await browser.newPage();
  page.on('pageerror', (error) => console.log('page error:', error.message));
  await page.route('**/bake.html', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }),
  );
  await page.goto(server.resolvedUrls.local[0] + 'bake.html');
  const { files, colors } = await page.evaluate(async (only) => {
    const { bakeRaidArena } = await import('/tools/assets/raid-arena/bake-page.ts');
    return bakeRaidArena(only);
  }, process.argv[2]);
  mkdirSync(out, { recursive: true });
  for (const [name, base64] of Object.entries(files)) {
    const bytes = linkWebpImages(Buffer.from(base64, 'base64'), colors);
    writeFileSync(join(out, name), bytes);
    console.log(`${name}: ${(bytes.length / 1024).toFixed(0)} kB`);
  }
} finally {
  await browser.close();
  await server.close();
}
