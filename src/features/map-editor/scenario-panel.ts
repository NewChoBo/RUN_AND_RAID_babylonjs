import { t } from '#content/locales/locale.ts';
import type { TranslationKey } from '#content/locales/resources.ts';
import { mapLimits, type EditorMap } from '#content/terrain/map-project.ts';
import { mapSize } from '#content/terrain/map-draft.ts';
import {
  isCircleCondition,
  type MapAction,
  type MapCondition,
  type MapEvent,
} from '#game/session/map-scenario.ts';
import { element, uiButton } from '../../ui/elements.ts';
import { eventSentence, mapObjectLabel } from './rule-text.ts';

type Key = TranslationKey<'editor'>;
const editorText = (key: Key) => t('editor', key);
function input(parent: HTMLElement, key: Key, onChange: (value: string) => void) {
  const row = element('label', parent, editorText(key));
  const field = element('input', row);
  field.className = 'ui-field';
  field.onchange = () => onChange(field.value);
  return field;
}
function quantity(
  parent: HTMLElement,
  key: Key,
  min: number,
  max: number,
  apply: (n: number) => void,
  refresh: () => void,
  step = 1,
) {
  const field = input(parent, key, () => {
    if (field.value !== '' && field.validity.valid) apply(field.valueAsNumber);
    refresh();
  });
  field.type = 'number';
  field.min = String(min);
  field.max = String(max);
  field.step = String(step);
  return field;
}
function choice<T extends Key>(
  parent: HTMLElement,
  key: Key,
  options: readonly T[],
  apply: (value: T) => void,
) {
  const row = element('label', parent, editorText(key));
  const select = element('select', row);
  select.className = 'ui-field';
  for (const value of options) select.add(new Option(editorText(value), value));
  select.onchange = () => apply(select.value as T);
  return select;
}

export function scenarioPanel(
  rules: HTMLElement,
  events: HTMLElement,
  current: () => EditorMap,
  update: (map: EditorMap) => void,
  refresh: () => void,
  openEvents: () => void,
) {
  let selected: string | undefined;
  let picking = false;
  const event = () => current().scenario.events.find((e) => e.id === selected);
  function writeEvents(next: readonly MapEvent[]) {
    update({ ...current(), scenario: { ...current().scenario, events: next } });
  }
  function edit(patch: Partial<MapEvent>) {
    writeEvents(current().scenario.events.map((e) => (e.id === selected ? { ...e, ...patch } : e)));
  }
  const title = input(rules, 'mapName', (value) => {
    const name = value.trim();
    if (name && name !== current().name) update({ ...current(), name });
    else refresh();
  });
  title.maxLength = mapLimits.name;
  const view = choice(rules, 'playView', ['quarter', 'third'], (value) =>
    update({ ...current(), view: value }),
  );
  function rule(key: 'target' | 'limit', max: number) {
    return quantity(
      rules,
      key,
      0,
      max,
      (n) => update({ ...current(), scenario: { ...current().scenario, [key]: n } }),
      refresh,
    );
  }
  const target = rule('target', mapLimits.points),
    limit = rule('limit', mapLimits.seconds);
  element('small', rules, editorText('rulesHint'));
  element('h2', rules, editorText('outcomeRules'));
  const summaries = element('div', rules);
  summaries.className = 'map-editor-form';
  const presets = element('div', rules);
  presets.className = 'map-editor-form';
  function defaultCondition(kind: MapCondition['kind']): MapCondition {
    switch (kind) {
      case 'kills':
        return { kind, count: 5 };
      case 'destroyed':
        return {
          kind,
          object: current().pieces.find((p) => typeof p.asset === 'string')?.id ?? '',
        };
      case 'region':
        return { kind, x: 0, z: 0, radius: 2 };
      case 'elapsed':
        return { kind, seconds: 5 };
      default:
        return { kind };
    }
  }
  for (const [kind, text, result] of [
    ['kills', 'addKills', 'win'],
    ['soleSurvivor', 'addSurvivor', 'win'],
    ['destroyed', 'addDestroyed', 'lose'],
  ] as const)
    presets.append(
      uiButton(editorText(text), {
        variant: 'compact',
        action() {
          selected = crypto.randomUUID();
          writeEvents([
            ...current().scenario.events,
            { id: selected, when: defaultCondition(kind), action: { kind: result } },
          ]);
          openEvents();
        },
      }),
    );
  const listLabel = element('label', events, editorText('eventList'));
  const list = element('select', listLabel);
  list.className = 'ui-field';
  list.size = 3;
  list.onchange = () => {
    selected = list.value;
    picking = false;
    refresh();
  };
  const commands = element('div', events);
  commands.className = 'map-editor-commands';
  const add = uiButton(editorText('addEvent'), {
    variant: 'compact',
    action() {
      const id = crypto.randomUUID();
      selected = id;
      picking = false;
      writeEvents([
        ...current().scenario.events,
        { id, when: { kind: 'start' }, action: { kind: 'score', points: 1 } },
      ]);
    },
  });
  const remove = uiButton(editorText('removeEvent'), {
    variant: 'compact',
    action() {
      const next = current().scenario.events.filter((e) => e.id !== selected);
      selected = next[0]?.id;
      picking = false;
      writeEvents(next);
    },
  });
  function move(offset: number) {
    const ordered = [...current().scenario.events];
    const i = ordered.findIndex((e) => e.id === selected);
    if (i < 0 || !ordered[i + offset]) return;
    const moved = ordered.splice(i, 1)[0]!;
    ordered.splice(i + offset, 0, moved);
    writeEvents(ordered);
  }
  const earlier = uiButton(editorText('earlier'), { variant: 'compact', action: () => move(-1) });
  const later = uiButton(editorText('later'), { variant: 'compact', action: () => move(1) });
  commands.append(add, remove, earlier, later);
  element('small', events, editorText('eventHint'));
  const form = element('div', events);
  form.className = 'map-editor-form';
  const when = choice(
    form,
    'condition',
    ['start', 'elapsed', 'region', 'kills', 'soleSurvivor', 'destroyed'],
    (kind) => {
      picking = false;
      edit({ when: defaultCondition(kind) });
    },
  );
  const combat = element('div', form);
  const killCount = quantity(
    combat,
    'killCount',
    1,
    mapLimits.points,
    (count) => edit({ when: { kind: 'kills', count } }),
    refresh,
  );
  const elimination = element('small', form, editorText('eliminationHint'));
  const objective = element('div', form);
  objective.className = 'map-editor-form';
  const object = element('select', element('label', objective, editorText('objectTarget')));
  object.className = 'ui-field';
  object.onchange = () => edit({ when: { kind: 'destroyed', object: object.value } });
  const ownership = choice(objective, 'objectSide', ['defend', 'attack'], (side) => {
    update({
      ...current(),
      pieces: current().pieces.map((p) => (p.id === object.value ? { ...p, side } : p)),
    });
  });
  const sentence = element('output', form);
  sentence.className = 'map-rule-sentence';
  const timing = element('div', form);
  const seconds = quantity(
    timing,
    'afterSeconds',
    1,
    mapLimits.seconds,
    (n) => edit({ when: { kind: 'elapsed', seconds: n } }),
    refresh,
  );
  const region = element('div', form);
  region.className = 'map-editor-region';
  function location(key: 'x' | 'z' | 'radius', label: Key, min: number, max: number) {
    return quantity(
      region,
      label,
      min,
      max,
      (n) => {
        const w = event()?.when;
        if (w && isCircleCondition(w)) edit({ when: { ...w, [key]: n } });
      },
      refresh,
      0.1,
    );
  }
  const x = location('x', 'regionX', -mapSize.x / 2, mapSize.x / 2),
    z = location('z', 'regionZ', -mapSize.z / 2, mapSize.z / 2);
  const radius = location('radius', 'radius', 0.5, mapLimits.radius);
  const pick = uiButton(editorText('pickRegion'), {
    variant: 'compact',
    action() {
      picking = !picking;
      refresh();
    },
  });
  region.append(pick);
  const actionSelect = choice(form, 'action', ['score', 'message', 'win', 'lose'], (kind) => {
    const action: MapAction =
      kind === 'score'
        ? { kind, points: 1 }
        : kind === 'message'
          ? { kind, text: editorText('startMessage') }
          : { kind };
    edit({ action });
  });
  const scoring = element('div', form);
  const points = quantity(
    scoring,
    'points',
    1,
    mapLimits.points,
    (n) => edit({ action: { kind: 'score', points: n } }),
    refresh,
  );
  const note = element('div', form);
  const message = input(note, 'messageText', (text) => edit({ action: { kind: 'message', text } }));
  message.maxLength = mapLimits.message;
  form.append(sentence);
  let lastMap: EditorMap | undefined;
  return {
    form,
    get picking() {
      return picking;
    },
    cancelPick() {
      picking = false;
    },
    pickAt(px: number, pz: number) {
      const w = event()?.when;
      if (!picking || !w || !isCircleCondition(w)) return;
      picking = false;
      edit({ when: { ...w, x: Math.round(px * 10) / 10, z: Math.round(pz * 10) / 10 } });
    },
    region() {
      const w = event()?.when;
      return w && isCircleCondition(w) ? w : undefined;
    },
    paint() {
      const m = current(),
        s = m.scenario;
      title.value = m.name;
      view.value = m.view;
      target.value = String(s.target);
      limit.value = String(s.limit);
      if (lastMap !== m) {
        lastMap = m;
        summaries.replaceChildren(
          ...s.events
            .filter((e) => e.action.kind === 'win' || e.action.kind === 'lose')
            .map((e) =>
              uiButton(eventSentence(e, m), {
                variant: 'plain',
                action() {
                  selected = e.id;
                  openEvents();
                },
              }),
            ),
        );
        object.replaceChildren(
          new Option(editorText('chooseObject'), ''),
          ...m.pieces
            .filter((p) => typeof p.asset === 'string')
            .map((p) => new Option(mapObjectLabel(m, p.id), p.id)),
        );
      }
      if (!event()) {
        selected = s.events[0]?.id;
        picking = false;
      }
      s.events.forEach((e, i) => {
        const label = i + 1 + ' · ' + eventSentence(e, m);
        const opt = list.options[i];
        if (!opt) list.add(new Option(label, e.id));
        else {
          if (opt.text !== label) opt.text = label;
          opt.value = e.id;
        }
      });
      while (list.length > s.events.length) list.remove(list.length - 1);
      list.value = selected ?? '';
      const e = event();
      earlier.disabled = !e || e === s.events[0];
      later.disabled = !e || e === s.events.at(-1);
      form.hidden = !e || events.hidden;
      remove.disabled = !e;
      if (!e) return;
      when.value = e.when.kind;
      sentence.textContent = eventSentence(e, m);
      combat.hidden = e.when.kind !== 'kills';
      if (e.when.kind === 'kills') killCount.value = String(e.when.count);
      elimination.hidden = e.when.kind !== 'soleSurvivor';
      objective.hidden = e.when.kind !== 'destroyed';
      if (e.when.kind === 'destroyed') {
        const id = e.when.object;
        const p = m.pieces.find((piece) => piece.id === id && typeof piece.asset === 'string');
        object.value = p?.id ?? '';
        ownership.disabled = !p;
        ownership.value = p?.side ?? 'defend';
      }
      actionSelect.value = e.action.kind;
      region.hidden = !isCircleCondition(e.when);
      timing.hidden = e.when.kind !== 'elapsed';
      scoring.hidden = e.action.kind !== 'score';
      note.hidden = e.action.kind !== 'message';
      if (isCircleCondition(e.when)) {
        x.value = String(e.when.x);
        z.value = String(e.when.z);
        radius.value = String(e.when.radius);
      }
      if (e.when.kind === 'elapsed') seconds.value = String(e.when.seconds);
      if (e.action.kind === 'score') points.value = String(e.action.points);
      if (e.action.kind === 'message') message.value = e.action.text;
      pick.setAttribute('aria-pressed', String(picking));
    },
  };
}
