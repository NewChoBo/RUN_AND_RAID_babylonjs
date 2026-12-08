import './map-editor.css';
import { t } from '#content/locales/locale.ts';
import type { TranslationKey } from '#content/locales/resources.ts';
import {
  draftBlock,
  draftFieldMap,
  fitPiece,
  mapSize,
  maxPieceScale,
  newMapDraft,
  paletteAssets,
  readMapDraft,
  type MapPiece,
} from '#content/terrain/map-draft.ts';
import type { FieldMap } from '#content/terrain/field-maps.ts';
import { editorFrame } from '#presentation/terrain/editor-scene.ts';
import {
  openMapEditorView,
  type MapEditorView,
} from '../../platform/browser/rendering/map-editor-view.ts';
import { element, uiButton } from '../../ui/elements.ts';

const draftKey = 'run-and-raid.map-editor.courtyard.v1';
const label = (key: TranslationKey<'editor'>) => t('editor', key);
const nameOf = (asset: MapPiece['asset']) =>
  label(typeof asset === 'number' ? draftBlock(asset).kind : asset);

export function openMapEditor(
  signal: AbortSignal,
  exit: () => void,
  play: (map: FieldMap, lifetime: AbortSignal, back: () => void) => void,
) {
  const main = element('main', document.body);
  main.className = 'map-editor ui-surface';
  let pieces = newMapDraft(),
    storageFailed = false;
  try {
    pieces = readMapDraft(localStorage.getItem(draftKey)) ?? pieces;
  } catch {
    storageFailed = true;
  }
  const history: MapPiece[][] = [];
  let selected: string | undefined,
    armed: MapPiece['asset'] | undefined,
    view: MapEditorView | undefined;
  let trial: AbortController | undefined;
  let drag: { pointer: number; start: MapPiece[]; dx: number; dz: number } | undefined;
  let modelError = false;
  const bar = element('header', main);
  bar.className = 'map-editor-bar';
  bar.append(uiButton(t('survivors', 'exit'), { action: exit, variant: 'compact' }));
  element('h1', bar, t('ui', 'mapEditor'));
  const undo = uiButton(label('undo'), {
    action: () => {
      const last = history.pop();
      if (!last) return;
      pieces = last;
      if (!pieces.some((p) => p.id === selected)) selected = undefined;
      persist();
      refresh();
    },
    variant: 'compact',
  });
  const test = uiButton(label('test'), {
    action: () => {
      if (trial) return;
      trial = new AbortController();
      main.hidden = true;
      play(draftFieldMap(pieces), trial.signal, () => {
        trial?.abort();
        trial = undefined;
        main.hidden = false;
        test.focus();
      });
    },
    variant: 'raised',
  });
  const remove = uiButton(label('remove'), { action: erase, variant: 'compact' });
  bar.append(remove, undo, test);
  const side = element('aside', main);
  side.className = 'map-editor-tools';
  element('h2', side, label('assets'));
  const tools = element('div', side);
  tools.className = 'map-editor-palette';
  const buttons = paletteAssets.map((asset) => {
    const b = uiButton(nameOf(asset), {
      action: () => {
        armed = armed === asset ? undefined : asset;
        refresh();
        canvas.focus({ preventScroll: true });
      },
      variant: 'compact',
    });
    tools.append(b);
    return b;
  });
  const selectedLabel = element('label', side, label('objects'));
  const list = element('select', selectedLabel);
  list.className = 'ui-field';
  list.onchange = () => {
    armed = undefined;
    selected = list.value || undefined;
    refresh();
  };
  const fields = element('fieldset', side);
  fields.className = 'map-editor-fields';
  element('legend', fields, label('transform'));
  function number(key: 'x' | 'z' | 'scale', text: string, step: string) {
    const node = element('label', fields, text);
    const input = element('input', node);
    input.type = 'number';
    input.className = 'ui-field';
    input.step = step;
    input.onchange = () => {
      const p = current(),
        n = input.valueAsNumber;
      if (p && Number.isFinite(n)) {
        const before = pieces;
        replace(fitPiece({ ...p, [key]: key === 'scale' ? n / 100 : n }));
        commit(before);
      }
      refresh();
    };
    return input;
  }
  const x = number('x', 'X (m)', '0.5'),
    z = number('z', 'Z (m)', '0.5'),
    scale = number('scale', label('scale'), '5');
  scale.min = '25';
  const slider = element('input', fields);
  slider.type = 'range';
  slider.setAttribute('aria-label', label('sizeSlider'));
  slider.min = scale.min;
  slider.step = '1';
  let beforeResize: MapPiece[] | undefined;
  slider.oninput = () => {
    const p = current();
    if (!p) return;
    beforeResize ??= pieces;
    replace(fitPiece({ ...p, scale: slider.valueAsNumber / 100 }));
    refresh();
  };
  slider.onchange = () => {
    if (beforeResize) commit(beforeResize);
    beforeResize = undefined;
    refresh();
  };
  const work = element('section', main);
  work.className = 'map-editor-board';
  const canvas = element('canvas', work);
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', label('board'));
  const message = element('output', work);
  message.className = 'map-editor-message';
  message.setAttribute('aria-live', 'polite');
  const current = () => pieces.find((p) => p.id === selected);
  function persist() {
    try {
      localStorage.setItem(draftKey, JSON.stringify({ version: 1, pieces }));
      storageFailed = false;
    } catch {
      storageFailed = true;
    }
  }
  function commit(before: MapPiece[]) {
    if (before === pieces) return;
    history.push(before);
    if (history.length > 40) history.shift();
    persist();
  }
  function replace(piece: MapPiece) {
    const old = current();
    if (old && old.x === piece.x && old.z === piece.z && old.scale === piece.scale) return;
    pieces = pieces.map((p) => (p.id === piece.id ? piece : p));
  }
  function erase() {
    if (!current()) return;
    const before = pieces;
    pieces = pieces.filter((p) => p.id !== selected);
    selected = undefined;
    armed = undefined;
    commit(before);
    refresh();
  }
  function place(px: number, pz: number) {
    if (armed === undefined) return;
    const before = pieces;
    const p = fitPiece({ asset: armed, id: crypto.randomUUID(), x: px, z: pz, scale: 1 });
    pieces = [...pieces, p];
    selected = p.id;
    armed = undefined;
    commit(before);
    refresh();
  }
  function refresh() {
    const p = current();
    view?.show(editorFrame(pieces, selected));
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(paletteAssets[i] === armed)));
    // Keep the same options (and keyboard focus) during pointer movement.
    if (
      list.options.length !== pieces.length + 1 ||
      pieces.some((v, i) => list.options[i + 1]?.value !== v.id)
    ) {
      list.replaceChildren(new Option(label('none'), ''));
      pieces.forEach((v, i) => list.add(new Option(`${i + 1} · ${nameOf(v.asset)}`, v.id)));
    }
    list.value = selected ?? '';
    fields.disabled = remove.disabled = !p;
    undo.disabled = !history.length;
    if (p) {
      x.value = String(+p.x.toFixed(2));
      z.value = String(+p.z.toFixed(2));
      scale.max = String(100 * maxPieceScale(p.asset));
      scale.value = String(+(100 * p.scale).toFixed(1));
      slider.max = scale.max;
      slider.value = scale.value;
    } else {
      x.value = z.value = scale.value = '';
    }
    canvas.style.cursor = armed !== undefined ? 'crosshair' : drag ? 'grabbing' : 'grab';
    const hint = !view
      ? label('loading')
      : armed !== undefined
        ? t('editor', 'placing', { name: nameOf(armed) })
        : label(p ? 'moving' : 'select');
    const status = [
      hint,
      storageFailed ? label('unsaved') : '',
      modelError ? label('modelError') : '',
    ]
      .filter(Boolean)
      .join(' · ');
    if (message.textContent !== status) message.textContent = status;
  }
  canvas.onpointerdown = (e) => {
    if (!view || e.button !== 0 || drag) return;
    canvas.focus({ preventScroll: true });
    const point = view.ground(e.clientX, e.clientY);
    if (armed !== undefined) {
      if (point) place(point.x, point.z);
      return;
    }
    selected = view.hit(e.clientX, e.clientY);
    const p = current();
    if (p && point) {
      drag = {
        pointer: e.pointerId,
        start: pieces,
        dx: p.x - point.x,
        dz: p.z - point.z,
      };
      canvas.setPointerCapture(e.pointerId);
    }
    refresh();
  };
  canvas.onpointermove = (e) => {
    if (drag?.pointer !== e.pointerId || !view) return;
    const point = view.ground(e.clientX, e.clientY),
      p = current();
    if (!point || !p) return;
    replace(fitPiece({ ...p, x: point.x + drag.dx, z: point.z + drag.dz }));
    refresh();
  };
  function finish(e: PointerEvent, cancel: boolean) {
    if (!drag || drag.pointer !== e.pointerId) return;
    const before = drag.start;
    drag = undefined;
    if (cancel) pieces = before;
    else commit(before);
    refresh();
  }
  canvas.onpointerup = (e) => finish(e, false);
  canvas.onpointercancel = canvas.onlostpointercapture = (e) => finish(e, true);
  canvas.onkeydown = (e) => {
    if (drag) return;
    const p = current();
    if (e.key === 'Escape') {
      armed = undefined;
      selected = undefined;
      refresh();
    } else if (armed !== undefined && e.key === 'Enter') {
      place(0, 0);
    } else if (p && e.key === 'Delete') {
      erase();
    } else if (p && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      const before = pieces;
      replace(
        fitPiece({
          ...p,
          x: p.x + (Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')) * 0.5,
          z: p.z + (Number(e.key === 'ArrowUp') - Number(e.key === 'ArrowDown')) * 0.5,
        }),
      );
      commit(before);
      refresh();
    } else return;
    e.preventDefault();
  };
  x.min = String(-mapSize.x / 2);
  x.max = String(mapSize.x / 2);
  z.min = String(-mapSize.z / 2);
  z.max = String(mapSize.z / 2);
  refresh();
  signal.addEventListener(
    'abort',
    () => {
      trial?.abort();
      main.remove();
    },
    { once: true },
  );
  void openMapEditorView(canvas, signal, () => {
    modelError = true;
    refresh();
  })
    .then((loaded) => {
      if (!signal.aborted) {
        view = loaded;
        refresh();
      }
    })
    .catch(() => {
      if (!signal.aborted) message.textContent = label('viewError');
    });
}
