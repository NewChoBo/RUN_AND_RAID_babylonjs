import { translate } from '#content/locales/locale.ts';
import './library.css';
import { createModelPreview } from '../../../platform/babylon/model-preview-loader.ts';
type Entry = {
  id: string;
  path: string;
  group: string;
  kind: string;
  state: string;
  hierarchy?: string;
  nodes?: number;
  texture?: string;
  model?: string;
  thumbnail?: string;
  width?: number;
  height?: number;
  embeddedImages?: number;
  clips?: string[];
  missingBitmaps?: string[];
  materialMatches?: Record<string, string>;
};
const base = './player-assets/';
const el = <T extends HTMLElement>(id: string) => document.querySelector<T>('#' + id)!;
const group = el<HTMLSelectElement>('group'),
  entries = el<HTMLSelectElement>('entries'),
  filter = el<HTMLInputElement>('filter');
const picture = el<HTMLImageElement>('picture'),
  canvas = el<HTMLCanvasElement>('model'),
  download = el<HTMLAnchorElement>('download');
const status = el('status'),
  info = el('info');
let source: Entry[] = [];
const preview = createModelPreview(canvas, () => !canvas.hidden && !el('library').hidden);
function choose() {
  const item = source.find((r) => r.id === entries.value);
  canvas.hidden = picture.hidden = download.hidden = true;
  status.textContent = info.textContent = '';
  el('name').textContent = item?.path ?? translate('ui', 'noResults');
  if (!item) {
    preview.clear();
    return;
  }
  const image = item.texture ?? item.thumbnail;
  const showImage = () => {
    if (image) {
      picture.src = base + image;
      picture.hidden = false;
    }
  };
  const file = item.model ?? item.texture ?? item.hierarchy;
  if (file) {
    download.href = base + file;
    download.hidden = false;
    download.textContent = item.model
      ? translate('ui', 'downloadGlb')
      : item.hierarchy
        ? translate('ui', 'downloadBones')
        : translate('ui', 'downloadPng');
    download.download = file.split('/').at(-1)!;
  }
  if (!item.model || item.state === 'rig') {
    preview.clear();
    showImage();
    status.textContent = item.texture
      ? item.width + ' × ' + item.height + ' PNG'
      : item.hierarchy
        ? translate('ui', 'hierarchy', { count: item.nodes ?? 0 })
        : translate('ui', 'noMesh');
    return;
  }
  status.textContent = translate('ui', 'loading3d');
  canvas.hidden = false;
  void preview.load(base + item.model, {
    ready(clips) {
      status.textContent = item.clips?.length
        ? translate('ui', 'clipCount', { count: item.clips.length })
        : translate('ui', 'staticModel');
      clips[0]?.start(true);
      const details = [
        item.kind === 'motion' && !item.clips?.length ? translate('ui', 'singlePose') : '',
        Object.values(item.materialMatches ?? {}).some((reason) => reason.startsWith('skin-name'))
          ? translate('ui', 'matchedTextures')
          : '',
        item.embeddedImages === 0 ? translate('ui', 'noTextures') : '',
        item.missingBitmaps?.length
          ? translate('ui', 'missingFiles', { count: item.missingBitmaps.length })
          : '',
      ];
      info.textContent = details.filter(Boolean).join(' · ');
    },
    failed() {
      canvas.hidden = true;
      showImage();
      status.textContent = translate('ui', 'previewError');
    },
  });
}
function list() {
  const term = filter.value.trim().toLowerCase();
  const rows = source.filter(
    (r) => (!group.value || r.group === group.value) && r.path.toLowerCase().includes(term),
  );
  entries.replaceChildren(...rows.map((r) => new Option(r.path.slice(r.group.length + 1), r.id)));
  const preferred = rows.find((r) => r.path.toLowerCase() === 'hammer/hammer#default.max');
  if (rows.length) entries.value = preferred?.id ?? rows[0]!.id;
  el('count').textContent = rows.length + ' / ' + source.length;
  choose();
}
async function start() {
  const data = await fetch(base + 'catalog.json');
  if (!data.ok) throw Error('catalog');
  const payload = await data.json();
  if (payload.version !== 1 || !Array.isArray(payload.files)) throw Error('catalog version');
  source = payload.files;
  group.add(new Option(translate('ui', 'all'), ''));
  for (const key of [...new Set(source.map((r) => r.group))].sort())
    group.add(new Option(key, key));
  group.addEventListener('change', list);
  filter.addEventListener('input', list);
  entries.addEventListener('change', () => void choose());
  list();
  group.disabled = filter.disabled = entries.disabled = false;
}
void start().catch(() => {
  el('name').textContent = translate('ui', 'prepareAssets');
  status.textContent = translate('ui', 'assetInstructions');
  canvas.hidden = true;
});
