import type { BurstLightStyle } from '#content/combat/hero-fx/types.ts';
import { abyssFx } from '#content/combat/hero-fx/abyss.ts';
import { swiftFx } from '#content/combat/hero-fx/swift.ts';
import { longshotFx } from '#content/combat/hero-fx/longshot.ts';
import { valletFx } from '#content/combat/hero-fx/vallet.ts';
import { jadeFx } from '#content/combat/hero-fx/jade.ts';
import type { LightPattern } from '#engine-interface/fx.ts';
import { ko } from '#content/locales/ko.ts';
import { ORIGINAL_HERO_IDS } from '#game/heroes/hero-id.ts';
import { authoredCombatHz } from '#game/session/tick-time.ts';
import { longestImpactBurstTicks } from '#presentation/combat/impact-shape.ts';
import { dialogHeader } from '../../../ui/dialog.ts';
import { element, uiButton } from '../../../ui/elements.ts';
import { touchPicker } from '../../../ui/touch-picker.ts';
import {
  openFxLabView,
  type FxLabMotion,
  type FxLabView,
} from '../../../platform/browser/rendering/fx-lab-view.ts';

const patterns: Record<LightPattern, string> = {
  halo: '후광',
  glint: '섬광',
  haze: '잔광',
  mist: '안개',
  'status-spread': '확산',
  'fire-rim': '불꽃 테두리',
};

const presetWithMotion = (
  label: string,
  style: BurstLightStyle,
  hero: FxLabMotion['hero'],
  clip: string,
  effectTick: number,
  atCaster = false,
) => ({ label, style, motion: { hero, clip }, effectTick, atCaster });

const presets = {
  blank: presetWithMotion(
    '새 효과',
    { color: '#9acaff', pattern: 'halo', opacity: 0.8, ticks: 8, width: [1, 2] },
    'hammer',
    'pulse',
    10,
    true,
  ),
  abyss: presetWithMotion('어비스 Q · 적중', abyssFx.skills.q.contactLight, 'abyss', 'pulse', 12),
  swift: presetWithMotion('스위프트 R · 적중', swiftFx.skills.r.contactLight, 'swift', 'fury', 1),
  longshot: presetWithMotion(
    '롱샷 R · 발사',
    longshotFx.skills.r.releaseLight,
    'longshot',
    'fury',
    30,
    true,
  ),
  vallet: presetWithMotion(
    '발렛 · 평타 발사',
    valletFx.basic.releaseLight,
    'vallet',
    'basic',
    6,
    true,
  ),
  bleed: presetWithMotion(
    '발렛 R · 출혈',
    valletFx.skills.r.periodicContactLight,
    'vallet',
    'fury',
    30,
  ),
  jade: presetWithMotion('제이드 E · 연결 끝점', jadeFx.skills.e.linkEndpoint, 'jade', 'field', 0),
};
type Preset = keyof typeof presets;
const attackClips = { basic: '평타', pulse: 'Q', bolt: 'W', field: 'E', fury: 'R' };
const motionChoices = ORIGINAL_HERO_IDS.flatMap((hero) =>
  Object.entries(attackClips).map(([clip, name]) => ({
    value: `${hero}:${clip}`,
    label: `${ko.raid[hero]} ${name}`,
    group: ko.raid[hero],
    motion: { hero, clip },
  })),
);
const motionKey = ({ hero, clip }: FxLabMotion) => `${hero}:${clip}`;

export function mountFxLab(parent: HTMLElement) {
  const dialog = element('dialog', parent);
  dialog.className = 'ui-dialog fx-lab';
  dialogHeader(dialog, 'FX 실험장', { autofocusClose: true });
  const body = element('div', dialog);
  body.className = 'ui-dialog-body fx-lab-layout';
  const preview = element('section', body);
  preview.className = 'fx-lab-preview';
  const canvas = element('canvas', preview);
  canvas.setAttribute('aria-label', 'Babylon 효과 미리보기');
  const playback = element('div', preview);
  playback.className = 'ui-actions';
  const status = element('p', preview);
  status.setAttribute('role', 'status');
  const editor = element('section', body);
  editor.className = 'fx-lab-editor';
  const tools = element('div', editor);
  tools.className = 'ui-actions';
  let preset: Preset = 'blank';
  let style: BurstLightStyle = presets.blank.style;
  let view: FxLabView | undefined;
  let opening: AbortController | undefined;
  let loadingMotion: AbortController | undefined;
  let motion = presets.blank.motion;
  let motionTicks = 0;
  let effectTick = presets.blank.effectTick;
  let atCaster = presets.blank.atCaster;
  let showImpact = true;
  let animation = 0;
  let reference = false;
  const picked = uiButton('', { variant: 'compact' });
  const picker = touchPicker(picked, '기준 효과', (value) => {
    if (Object.hasOwn(presets, value)) {
      preset = value as Preset;
      reset();
    }
  });
  picker.set(
    Object.entries(presets).map(([value, { label }]) => ({ value, label })),
    preset,
  );
  tools.append(picked, uiButton('기준값 복원', { variant: 'compact', action: reset }));
  const pickMotion = uiButton('', { variant: 'compact' });
  const motionPicker = touchPicker(pickMotion, '동작', (value) => {
    const choice = motionChoices.find((item) => item.value === value);
    if (choice) {
      motion = choice.motion;
      void showMotion();
    }
  });
  motionPicker.set(motionChoices, motionKey(motion));
  tools.append(pickMotion);
  const anchor = uiButton('표시 위치 · 시전자', {
    variant: 'compact',
    action: () => {
      atCaster = !atCaster;
      updateAnchor();
      draw(timeline.valueAsNumber);
    },
  });
  tools.append(anchor);
  const impactButton = uiButton('허수아비 피격', {
    variant: 'compact',
    action: () => {
      showImpact = !showImpact;
      impactButton.setAttribute('aria-pressed', String(showImpact));
      draw(timeline.valueAsNumber);
    },
  });
  impactButton.setAttribute('aria-pressed', String(showImpact));
  tools.append(impactButton);

  const labels = new Map<LightPattern, HTMLButtonElement>();
  const patternGroup = element('div', editor);
  patternGroup.className = 'ui-actions';
  patternGroup.setAttribute('role', 'group');
  patternGroup.setAttribute('aria-label', '빛 패턴');
  for (const [key, text] of Object.entries(patterns)) {
    const pattern = key as LightPattern;
    const button = uiButton(text, { variant: 'compact', action: () => change({ pattern }) });
    labels.set(pattern, button);
    patternGroup.append(button);
  }
  const fields = element('div', editor);
  fields.className = 'fx-lab-fields';
  const color = element('input', element('label', fields, '색상'));
  color.type = 'color';
  color.className = 'ui-field';
  color.oninput = () => change({ color: color.value });

  const setOpacity = range(fields, '불투명도', 0, 1, 0.01, (opacity) => change({ opacity }));
  const setRoughness = range(fields, '거칠기', 0, 1, 0.25, (roughness) => change({ roughness }));
  const setTicks = range(fields, '지속 시간 (틱)', 1, 90, 1, (ticks) => change({ ticks }));
  const setEffectTick = range(fields, '효과 시작 위치 (틱)', 0, 90, 1, (tick) => {
    effectTick = tick;
    setEffectTick(tick);
    cancelAnimationFrame(animation);
    draw(effectTick);
  });
  const setStart = range(fields, '시작 너비 (m)', 0.1, 8, 0.05, (width) =>
    change({ width: [width, style.width[1]] }),
  );
  const setEnd = range(fields, '끝 너비 (m)', 0.1, 8, 0.05, (width) =>
    change({ width: [style.width[0], width] }),
  );
  const setRotation = range(fields, '회전 (°)', -180, 180, 0.1, (degrees) =>
    change({ rotation: (degrees * Math.PI) / 180 }),
  );

  const exportPane = element('details', editor);
  element('summary', exportPane, '설정 JSON');
  const json = element('textarea', element('label', exportPane, '빛 효과 설정값'));
  json.className = 'ui-field';
  json.readOnly = true;
  json.rows = 9;
  exportPane.append(
    uiButton('JSON 복사', {
      variant: 'compact',
      action: () => {
        json.select();
        if (!navigator.clipboard) {
          status.textContent = '선택한 JSON을 직접 복사할 수 있습니다.';
          return;
        }
        void navigator.clipboard.writeText(json.value).then(
          () => (status.textContent = '설정 JSON을 복사했습니다.'),
          () => (status.textContent = '선택한 JSON을 직접 복사할 수 있습니다.'),
        );
      },
    }),
  );

  const playButton = uiButton('재생', { variant: 'raised', action: play });
  const compare = uiButton('기준 효과 보기', {
    variant: 'compact',
    action: () => setReference(!reference),
  });
  playback.append(playButton, compare);
  const timeline = element('input', element('label', preview, '재생 위치 (틱)'));
  timeline.type = 'range';
  timeline.className = 'ui-field';
  timeline.min = '0';
  timeline.step = '0.1';
  timeline.oninput = () => {
    cancelAnimationFrame(animation);
    draw(timeline.valueAsNumber);
  };

  function shownStyle() {
    return reference ? presets[preset].style : style;
  }
  function endTick() {
    return Math.max(
      motionTicks,
      effectTick + shownStyle().ticks,
      effectTick + (showImpact ? longestImpactBurstTicks : 0),
    );
  }
  function draw(age: number) {
    const current = shownStyle();
    timeline.max = String(endTick());
    const frame = Math.min(age, endTick());
    timeline.value = String(frame);
    view?.draw(current, frame - effectTick, frame / authoredCombatHz, atCaster, showImpact);
  }
  function play() {
    if (!view) return;
    cancelAnimationFrame(animation);
    const start = performance.now();
    const step = (now: number) => {
      const age = ((now - start) / 1000) * authoredCombatHz;
      draw(age);
      if (age < endTick()) animation = requestAnimationFrame(step);
    };
    draw(0);
    animation = requestAnimationFrame(step);
  }
  function setReference(next: boolean, age = timeline.valueAsNumber) {
    reference = next;
    compare.setAttribute('aria-pressed', String(reference));
    compare.textContent = reference ? '편집 효과 보기' : '기준 효과 보기';
    cancelAnimationFrame(animation);
    draw(age);
  }
  function updateFields() {
    for (const [pattern, button] of labels)
      button.setAttribute('aria-pressed', String(style.pattern === pattern));
    color.value = style.color;
    setOpacity(style.opacity);
    setRoughness(style.roughness ?? 0);
    setTicks(style.ticks);
    setStart(style.width[0]);
    setEnd(style.width[1]);
    setRotation(((style.rotation ?? 0) * 180) / Math.PI);
    json.value = JSON.stringify(style, null, 2);
  }
  function updateAnchor() {
    anchor.textContent = atCaster ? '표시 위치 · 시전자' : '표시 위치 · 대상';
  }
  function change(patch: Partial<BurstLightStyle>) {
    style = { ...style, ...patch };
    updateFields();
    const age = timeline.valueAsNumber;
    setReference(false, age >= effectTick && age < effectTick + style.ticks ? age : effectTick);
  }
  function reset() {
    const baseline = presets[preset];
    style = baseline.style;
    effectTick = baseline.effectTick;
    atCaster = baseline.atCaster;
    setEffectTick(effectTick);
    updateAnchor();
    motion = baseline.motion;
    motionPicker.setValue(motionKey(motion));
    updateFields();
    setReference(false, effectTick);
    void showMotion();
  }
  async function showMotion() {
    if (!view) return;
    loadingMotion?.abort();
    const { signal } = (loadingMotion = new AbortController());
    cancelAnimationFrame(animation);
    playButton.disabled = true;
    status.textContent = '캐릭터 동작을 불러오는 중입니다.';
    motionTicks = 0;
    try {
      const seconds = await view.loadMotion(motion, signal);
      if (signal.aborted) return;
      motionTicks = Math.ceil(seconds * authoredCombatHz);
      status.textContent = motionTicks ? '' : '이 모델에서 선택한 동작을 찾지 못했습니다.';
    } catch {
      if (signal.aborted) return;
      status.textContent = '캐릭터 동작을 불러올 수 없습니다.';
    }
    playButton.disabled = false;
    draw(effectTick);
  }
  function releaseView() {
    opening?.abort();
    opening = undefined;
    loadingMotion?.abort();
    loadingMotion = undefined;
    picker.close();
    motionPicker.close();
    cancelAnimationFrame(animation);
    view?.dispose();
    view = undefined;
  }
  dialog.addEventListener('close', () => {
    if (!dialog.open) releaseView();
  });
  reset();
  return {
    async open() {
      if (dialog.open) return;
      dialog.showModal();
      playButton.disabled = true;
      timeline.disabled = true;
      status.textContent = '미리보기를 불러오는 중입니다.';
      const { signal } = (opening = new AbortController());
      try {
        const next = await openFxLabView(canvas, signal);
        if (signal.aborted || !dialog.open) return next.dispose();
        view = next;
        timeline.disabled = false;
        draw(effectTick);
        void showMotion();
      } catch {
        if (!signal.aborted && dialog.open)
          status.textContent = 'Babylon 미리보기를 시작할 수 없습니다.';
      }
    },
    close() {
      if (!dialog.open) return;
      releaseView();
      dialog.close();
    },
  };
}

function range(
  parent: HTMLElement,
  title: string,
  min: number,
  max: number,
  step: number,
  onInput: (value: number) => void,
) {
  const label = element('label', parent, title);
  const value = element('output', label);
  const input = element('input', label);
  input.type = 'range';
  input.className = 'ui-field';
  input.setAttribute('aria-label', title);
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.oninput = () => onInput(input.valueAsNumber);
  return (next: number) => {
    const text = String(Number(next.toFixed(2)));
    input.value = text;
    value.textContent = text;
  };
}
