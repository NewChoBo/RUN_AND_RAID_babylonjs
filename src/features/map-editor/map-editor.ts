import './map-editor.css';
import { t } from '#content/locales/locale.ts';
import type { TranslationKey } from '#content/locales/resources.ts';
import {
  draftBlock,
  fitPiece,
  mapSize,
  maxPieceScale,
  paletteAssets,
  type MapPiece,
} from '#content/terrain/map-draft.ts';
import {
  editorMapDocument,
  editorMapFromDocument,
  initialLibrary,
  newEditorMap,
  readLibrary,
  type EditorMap,
  type MapLibrary,
} from '#content/terrain/map-project.ts';
import { readMapDocument, writeMapDocument } from '#game/terrain/map-document-io.ts';
import { quarterDirection } from '#presentation/terrain/quarter-view.ts';
import { editorFrame } from '#presentation/terrain/editor-scene.ts';
import {
  openMapEditorView,
  type MapEditorView,
} from '../../platform/browser/rendering/map-editor-view.ts';
import { element, uiButton } from '../../ui/elements.ts';
import { mountTabs } from '../../ui/tabs.ts';
import { scenarioPanel } from './scenario-panel.ts';

const draftKey = 'run-and-raid.map-editor.courtyard.v1';
const libraryKey = 'run-and-raid.map-editor.library.v2';
const label = (key: TranslationKey<'editor'>) => t('editor', key);
const nameOf = (asset: MapPiece['asset']) =>
  label(typeof asset === 'number' ? draftBlock(asset).kind : asset);

export function openMapEditor(
  signal: AbortSignal,
  exit: () => void,
  play: (map: EditorMap, lifetime: AbortSignal, back: () => void) => void,
  project?: { initial: MapLibrary; storageKey: string },
) {
  const main = element('main', document.body);
  main.className = 'map-editor ui-surface';
  const key = project?.storageKey ?? libraryKey;
  let library = project?.initial ?? initialLibrary(label('courtyard'), null),
    storageFailed = false;
  let damagedSave = false;
  try {
    const saved = localStorage.getItem(key);
    if (saved === null && !project)
      library = initialLibrary(label('courtyard'), localStorage.getItem(draftKey));
    else if (saved !== null) {
      const restored = readLibrary(saved);
      if (restored) library = restored;
      else damagedSave = storageFailed = true;
    }
  } catch {
    storageFailed = true;
  }
  let map = library.maps.find((m) => m.id === library.active)!;
  let pieces = map.pieces;
  const history: EditorMap[] = [];
  let selected: string | undefined,
    armed: MapPiece['asset'] | undefined,
    view: MapEditorView | undefined;
  let trial: AbortController | undefined;
  let drag: { pointer: number; start: MapPiece[]; dx: number; dz: number } | undefined;
  let modelError = false;
  let fileError = false;
  const bar = element('header', main);
  bar.className = 'map-editor-bar';
  bar.append(uiButton(t('field', 'exit'), { action: exit, variant: 'compact' }));
  element('h1', bar, t('ui', 'mapEditor'));
  const undo = uiButton(label('undo'), {
    action: () => {
      const last = history.pop();
      if (!last) return;
      map = last;
      pieces = map.pieces;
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
      play(map, trial.signal, () => {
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
  const files = element('div', side);
  files.className = 'map-editor-files';
  const mapLabel = element('label', files, label('myMaps'));
  const mapList = element('select', mapLabel);
  mapList.className = 'ui-field';
  mapList.onchange = () => switchMap(library.maps.find((m) => m.id === mapList.value)!);
  files.append(
    uiButton(label('newMap'), {
      variant: 'compact',
      action() {
        const next = newEditorMap(
          crypto.randomUUID(),
          t('editor', 'untitled', { value: library.maps.length + 1 }),
        );
        library = { ...library, maps: [...library.maps, next] };
        switchMap(next);
      },
    }),
  );
  // A map leaves and enters as a map document (docs/architecture/MAP.md).
  const transfer = element('div', files);
  transfer.className = 'ui-actions map-editor-transfer';
  const upload = element('input', transfer);
  upload.type = 'file';
  upload.hidden = true;
  upload.accept = '.json,application/json';
  upload.onchange = async () => {
    const file = upload.files?.[0];
    upload.value = '';
    if (!file) return;
    let read;
    try {
      const doc = readMapDocument(await file.text());
      read = doc.ok ? editorMapFromDocument(doc.value) : doc;
    } catch {
      read = undefined;
    }
    if (signal.aborted) return;
    fileError = !read?.ok;
    if (!read?.ok) return refresh();
    const taken = library.maps.some((m) => m.id === read.value.id);
    const next = taken ? { ...read.value, id: crypto.randomUUID() } : read.value;
    library = { ...library, maps: [...library.maps, next] };
    switchMap(next);
  };
  transfer.append(
    uiButton(label('exportMap'), {
      variant: 'compact',
      action() {
        const text = writeMapDocument(editorMapDocument(map), 2);
        const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        const anchor = element('a', document.body);
        anchor.hidden = true;
        anchor.href = url;
        anchor.download = `${map.name}.map.json`;
        try {
          anchor.click();
        } finally {
          anchor.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
        }
      },
    }),
    uiButton(label('importMap'), { variant: 'compact', action: () => upload.click() }),
  );
  const rail = element('div', side);
  rail.setAttribute('aria-label', label('workspace'));
  const tabs = (['scene', 'rules', 'events'] as const).map((key) => {
    const control = uiButton(label(key), { variant: 'compact' });
    control.id = 'editor-tab-' + key;
    rail.append(control);
    const panel = element('section', side);
    panel.id = 'editor-panel-' + key;
    panel.className = 'map-editor-panel';
    return { control, panel };
  });
  const [sceneTab, rulesTab, eventsTab] = [tabs[0]!, tabs[1]!, tabs[2]!];
  const designer = scenarioPanel(
    rulesTab.panel,
    eventsTab.panel,
    () => map,
    updateMap,
    refresh,
    () => {
      selectTab(eventsTab.control);
      eventsTab.control.focus();
    },
  );
  element('h2', sceneTab.panel, label('assets'));
  const tools = element('div', sceneTab.panel);
  tools.className = 'map-editor-palette';
  const buttons = paletteAssets.map((asset) => {
    const b = uiButton(nameOf(asset), {
      action: () => {
        armed = armed === asset ? undefined : asset;
        refresh();
        board.focus({ preventScroll: true });
      },
      variant: 'compact',
    });
    tools.append(b);
    return b;
  });
  const inspector = element('aside', main);
  inspector.className = 'map-editor-inspector';
  element('h2', inspector, label('inspector'));
  const properties = element('div', inspector);
  properties.className = 'map-editor-form';
  const selectedLabel = element('label', properties, label('objects'));
  const list = element('select', selectedLabel);
  list.className = 'ui-field';
  list.onchange = () => {
    armed = undefined;
    selected = list.value || undefined;
    selectTab(sceneTab.control);
    refresh();
  };
  const fields = element('fieldset', properties);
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
  const board = element('div', work);
  board.className = 'map-editor-view';
  board.tabIndex = 0;
  board.setAttribute('role', 'application');
  board.setAttribute('aria-label', label('board'));
  const cameraTools = element('div', work);
  cameraTools.className = 'map-editor-camera ui-surface';
  let hand = false,
    pan: { id: number; x: number; y: number } | undefined;
  const handButton = uiButton(label('pan'), {
    variant: 'compact',
    action() {
      hand = !hand;
      armed = undefined;
      designer.cancelPick();
      refresh();
    },
  });
  function lensButton(text: string, key: TranslationKey<'editor'>, action: () => void) {
    const b = uiButton(text, { action, variant: 'compact' });
    b.title = label(key);
    b.setAttribute('aria-label', b.title);
    return b;
  }
  cameraTools.append(
    handButton,
    lensButton('−', 'zoomOut', () => view?.zoom(1 / 1.25)),
    lensButton('+', 'zoomIn', () => view?.zoom(1.25)),
    lensButton(label('fit'), 'fit', () => view?.fit()),
  );
  board.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (e.deltaY) view?.zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12);
    },
    { passive: false },
  );
  const message = element('output', work);
  message.className = 'map-editor-message';
  message.setAttribute('aria-live', 'polite');
  const current = () => pieces.find((p) => p.id === selected);
  function switchMap(next: EditorMap) {
    fileError = false;
    map = next;
    pieces = map.pieces;
    selected = armed = undefined;
    drag = undefined;
    beforeResize = undefined;
    designer.cancelPick();
    history.length = 0;
    hand = false;
    pan = undefined;
    view?.fit();
    persist();
    refresh();
  }
  function persist() {
    library = {
      version: 2,
      active: map.id,
      maps: library.maps.map((m) => (m.id === map.id ? map : m)),
    };
    if (damagedSave) return;
    try {
      localStorage.setItem(key, JSON.stringify(library));
      storageFailed = false;
    } catch {
      storageFailed = true;
    }
  }
  function commit(before: MapPiece[]) {
    if (before === pieces) return;
    updateMap({ ...map, pieces }, false);
  }
  function updateMap(next: EditorMap, repaint = true) {
    history.push(map);
    if (history.length > 40) history.shift();
    map = next;
    pieces = map.pieces;
    persist();
    if (repaint) refresh();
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
    test.disabled = map.scenario.events.some(
      ({ when }) =>
        when.kind === 'destroyed' &&
        !pieces.some((piece) => piece.id === when.object && typeof piece.asset === 'string'),
    );
    test.title = test.disabled ? label('missingObjective') : '';
    properties.hidden = !eventsTab.panel.hidden;
    remove.hidden = !eventsTab.panel.hidden;
    designer.paint();
    view?.show(
      editorFrame(
        pieces,
        eventsTab.panel.hidden ? selected : undefined,
        eventsTab.panel.hidden ? undefined : designer.region(),
      ),
    );
    library.maps.forEach((m, i) => {
      const opt = mapList.options[i];
      if (!opt) mapList.add(new Option(m.name, m.id));
      else if (opt.text !== m.name) opt.text = m.name;
    });
    mapList.value = map.id;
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
    if (armed !== undefined || designer.picking) hand = false;
    handButton.setAttribute('aria-pressed', String(hand));
    board.style.cursor =
      armed !== undefined || designer.picking
        ? 'crosshair'
        : drag || pan
          ? 'grabbing'
          : hand
            ? 'grab'
            : 'default';
    const hint = !view
      ? label('loading')
      : designer.picking
        ? label('pickHint')
        : sceneTab.panel.hidden
          ? ''
          : armed !== undefined
            ? t('editor', 'placing', { name: nameOf(armed) })
            : label(p ? 'moving' : 'select');
    const status = [
      hint,
      test.disabled ? label('missingObjective') : '',
      storageFailed ? label('unsaved') : '',
      modelError ? label('modelError') : '',
      fileError ? label('importError') : '',
    ]
      .filter(Boolean)
      .join(' · ');
    if (message.textContent !== status) message.textContent = status;
    message.hidden = !status;
  }
  board.onpointerdown = (e) => {
    if (!view || drag || pan) return;
    if (e.button === 1 || (hand && e.button === 0)) {
      e.preventDefault();
      pan = { id: e.pointerId, x: e.clientX, y: e.clientY };
      board.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0) return;
    board.focus({ preventScroll: true });
    const point = view.ground(e.clientX, e.clientY);
    if (designer.picking) {
      if (point) designer.pickAt(point.x, point.z);
      return;
    }
    if (sceneTab.panel.hidden) return;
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
      board.setPointerCapture(e.pointerId);
    }
    refresh();
  };
  board.onpointermove = (e) => {
    if (pan?.id === e.pointerId) {
      view?.pan(e.clientX - pan.x, e.clientY - pan.y);
      pan.x = e.clientX;
      pan.y = e.clientY;
      return;
    }
    if (drag?.pointer !== e.pointerId || !view) return;
    const point = view.ground(e.clientX, e.clientY),
      p = current();
    if (!point || !p) return;
    replace(fitPiece({ ...p, x: point.x + drag.dx, z: point.z + drag.dz }));
    refresh();
  };
  function finish(e: PointerEvent, cancel: boolean) {
    if (pan?.id === e.pointerId) pan = undefined;
    if (!drag || drag.pointer !== e.pointerId) return;
    const before = drag.start;
    drag = undefined;
    if (cancel) pieces = before;
    else commit(before);
    refresh();
  }
  board.onpointerup = (e) => finish(e, false);
  board.onpointercancel = board.onlostpointercapture = (e) => finish(e, true);
  board.onkeydown = (e) => {
    if (drag) return;
    const p = current();
    if (e.key === 'Escape') {
      designer.cancelPick();
      armed = undefined;
      selected = undefined;
      refresh();
    } else if (sceneTab.panel.hidden) return;
    else if (armed !== undefined && e.key === 'Enter') {
      place(0, 0);
    } else if (p && e.key === 'Delete') {
      erase();
    } else if (p && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      const before = pieces;
      const delta = quarterDirection(
        Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft'),
        Number(e.key === 'ArrowUp') - Number(e.key === 'ArrowDown'),
      );
      replace(
        fitPiece({
          ...p,
          x: p.x + delta.x * 0.5,
          z: p.z + delta.z * 0.5,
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
  const selectTab = mountTabs(rail, tabs, () => {
    armed = undefined;
    designer.cancelPick();
    refresh();
  });
  const narrow = matchMedia('(max-width: 920px)');
  function dockInspector() {
    (narrow.matches ? sceneTab.panel : main).append(inspector);
    (narrow.matches ? eventsTab.panel : inspector).append(designer.form);
    list.size = narrow.matches ? 1 : 6;
  }
  narrow.addEventListener('change', dockInspector, { signal });
  dockInspector();
  undo.setAttribute('aria-keyshortcuts', 'Control+Z Meta+Z');
  main.addEventListener('keydown', (e) => {
    if (
      e.key.toLowerCase() !== 'z' ||
      !(e.ctrlKey || e.metaKey) ||
      e.altKey ||
      e.shiftKey ||
      drag ||
      (e.target instanceof HTMLInputElement && e.target.type !== 'range')
    )
      return;
    e.preventDefault();
    undo.click();
  });
  signal.addEventListener(
    'abort',
    () => {
      trial?.abort();
      main.remove();
    },
    { once: true },
  );
  void openMapEditorView(board, signal, () => {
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
