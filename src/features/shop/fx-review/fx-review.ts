import { korean } from '#content/locales/ko/run-and-raid.ts';
import { officialGuides } from '#content/raid/catalogs/official-guides.ts';
import { ORIGINAL_HERO_IDS } from '#game/raid/heroes/hero-id.ts';
import { button, element } from '../../../ui/elements.ts';
import { setButtonIcon } from '../../../ui/icons.ts';
import { choiceCard } from '../../../ui/touch-picker.ts';
import {
  conditionLabels,
  fxAreaCases,
  fxBasicEvidence,
  fxCriteria,
  fxStatusCases,
  fxTimingEvidence,
  fxWeaponCases,
  impactLabels,
} from './fx-review-criteria.ts';
import originalAudio from './original-audio.json' with { type: 'json' };
import originalAudit from './original-skill-audit.json' with { type: 'json' };
import originalAimAudit from './original-aim-audit.json' with { type: 'json' };
import originals from './original-scenes.json' with { type: 'json' };
import './fx-review.css';

type Hero = (typeof ORIGINAL_HERO_IDS)[number];
type Subject = Hero | 'wagon';
type OriginalScene = {
  video: string | null;
  start: number;
  duration: number;
  note: string;
  perspective?: { hero: string; relation: string };
};
type OriginalAudioTake = { id: string; video: string; start: number; duration: number };
type OriginalAudioSample = OriginalAudioTake & { title: string };
type AudioPhase = { at: number; label: string };
const auditLabels = {
  matched: '주요 장면 대응',
  difference: '차이 확인',
  evidence: '추가 증적 필요',
  updated: '리바이벌 개선 반영',
} as const;
const aimKindLabels = {
  enemy: '적 지정',
  ally: '아군·자신 지정',
  either: '아군·적 지정',
  unit: '유닛 지정',
  direction: '방향 조준',
  ground: '지점 지정',
  instant: '즉발',
  unknown: '미확인',
} as const;
const aimEvidenceLabels = {
  video: '영상에서 확인',
  guide: '운영진 표 기반',
  likely: '유력 · 추가 확인 필요',
  unknown: '증적 부족',
} as const;
const aimAudit = originalAimAudit as Readonly<
  Partial<
    Record<
      string,
      {
        kind: keyof typeof aimKindLabels;
        confidence: keyof typeof aimEvidenceLabels;
        note: string;
        aimClipStart?: number;
      }
    >
  >
>;
const skillAudit: Partial<Record<string, { status: keyof typeof auditLabels; note: string }>> =
  originalAudit as Record<string, { status: keyof typeof auditLabels; note: string }>;
const scenes: Partial<Record<string, OriginalScene>> = originals;
const originalAudioSkills = new Set<string>(originalAudio.skills);
const mutedOriginalAudio = new Set<string>(originalAudio.muted);
const withheldOriginalAudio = new Set<string>(originalAudio.withheldSkills);
const otherOriginalAudio: Partial<Record<Hero, readonly OriginalAudioSample[]>> =
  originalAudio.other;
const additionalOriginalAudio: Partial<Record<string, readonly OriginalAudioTake[]>> =
  originalAudio.additional;
const originalAudioPhases: Partial<Record<string, readonly AudioPhase[]>> = originalAudio.phases;
const slots = [
  ['Q', 'Pulse', 'magnusCharge'],
  ['W', 'Bolt', 'magnusTaunt'],
  ['E', 'Field', 'magnusCry'],
  ['R', 'Fury', 'magnusBattle'],
] as const;

const assetRoot = import.meta.env.BASE_URL + 'assets/raid/skill-fx/';
const sceneId = (hero: Hero, key: string, shield: boolean) =>
  hero + (shield ? '-shield-' : '-') + key.toLowerCase();
const originalCount = (hero: Hero, shield = false) =>
  slots.filter(([key]) => scenes[sceneId(hero, key, shield)]).length;
const timestamp = (time: number) =>
  Math.floor(time / 60) + ':' + (time % 60).toFixed(2).padStart(5, '0');
function perspectiveLabel(source: OriginalScene) {
  if (!source.perspective) return;
  const { hero, relation } = source.perspective;
  const viewer = ORIGINAL_HERO_IDS.find((id) => id === hero);
  if (!viewer || (relation !== 'ally' && relation !== 'enemy')) return;
  return `${relation === 'ally' ? '아군' : '상대'} ${korean[viewer]} 시점`;
}

function originalLink(parent: HTMLElement, source: { video: string; start: number }) {
  const link = element('a', parent, '원본 ' + timestamp(source.start));
  link.href = `https://www.youtube.com/watch?v=${source.video}&t=${Math.floor(source.start)}s`;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
}

function evidenceFrame(
  figure: HTMLElement,
  { url, alt, error, enlarge }: { url: string; alt: string; error: string; enlarge?: () => void },
) {
  const frame = enlarge ? button(figure, '', enlarge) : element('div', figure);
  frame.className = 'fx-review-frame ui-surface ui-surface--recessed';
  if (frame instanceof HTMLButtonElement) {
    frame.classList.add('ui-button');
    frame.setAttribute('aria-label', alt + ' 확대');
    frame.setAttribute('aria-haspopup', 'dialog');
  }
  const image = element('img', frame);
  image.alt = alt;
  image.decoding = 'async';
  if (enlarge) image.loading = 'lazy';
  image.onerror = () => {
    if (frame instanceof HTMLButtonElement) frame.disabled = true;
    frame.textContent = error;
  };
  image.src = url;
  return frame;
}

export function mountFxReview(panel: HTMLElement) {
  const shell = element('div', panel);
  shell.className = 'fx-review';
  const layout = element('div', shell);
  layout.className = 'fx-review-layout';
  const heroes = element('nav', layout);
  heroes.setAttribute('aria-label', '재현율 평가 대상');
  element('p', heroes, '영웅 · 원작 GIF');
  const section = element('section', layout);
  const mobile = element('select', section);
  mobile.className = 'ui-field fx-review-mobile';
  mobile.setAttribute('aria-label', '재현율 평가 대상');
  const heading = element('div', section);
  heading.className = 'fx-review-heading';
  const details = element('div', heading);
  const name = element('h2', details);
  const status = element('p', details);
  const originalGuide = element('a', details, '운영진 스킬표');
  originalGuide.target = '_blank';
  originalGuide.rel = 'noopener noreferrer';
  const actions = element('div', heading);
  actions.className = 'ui-actions';
  const stance = element('select', actions);
  stance.className = 'ui-field';
  stance.setAttribute('aria-label', '매그너스 모드');
  element('option', stance, '전투 모드').value = 'combat';
  element('option', stance, '방패 모드').value = 'shield';
  const player = element('audio', shell);
  player.hidden = true;
  player.preload = 'none';
  let playing: { control: HTMLButtonElement; label: string } | undefined;
  const audioStatus = element('p', section);
  audioStatus.setAttribute('role', 'status');
  audioStatus.hidden = true;

  function stopAudio() {
    player.pause();
    if (playing) {
      playing.control.textContent = playing.label;
      playing.control.setAttribute('aria-pressed', 'false');
      playing = undefined;
    }
  }

  player.addEventListener('ended', stopAudio);

  async function playAudio(control: HTMLButtonElement, url: string, offset: number) {
    const toggleOff = playing?.control === control;
    stopAudio();
    audioStatus.hidden = true;
    if (toggleOff) return;
    const selection = { control, label: control.textContent ?? '' };
    playing = selection;
    control.textContent = '효과음 정지';
    control.setAttribute('aria-pressed', 'true');
    player.src = url;
    try {
      if (offset) player.currentTime = offset;
      await player.play();
    } catch {
      if (playing !== selection) return;
      stopAudio();
      audioStatus.textContent = '효과음을 재생할 수 없습니다.';
      audioStatus.hidden = false;
    }
  }

  function audioButton(
    parent: HTMLElement,
    label: string,
    url: string,
    description: string,
    offset = 0,
  ) {
    const sound = button(parent, label, () => {
      void playAudio(sound, assetRoot + url, offset);
    });
    sound.className = 'ui-button ui-button--compact';
    sound.setAttribute('aria-pressed', 'false');
    sound.setAttribute('aria-label', description);
  }

  let subject: Subject = ORIGINAL_HERO_IDS[0];
  let revision = 0;
  let testDistance = 3;
  button(actions, '다시 재생', () => {
    revision++;
    render();
  }).className = 'ui-button ui-button--compact';
  const audit = element('details', section);
  audit.className = 'fx-review-measurement';
  element('summary', audit, '반복 비교 기준과 검증 케이스');
  const checklist = element('dl', audit);
  for (const [title, description] of fxCriteria) {
    element('dt', checklist, title);
    element('dd', checklist, description);
  }
  const reviewed = Object.keys(scenes).filter((id) => skillAudit[id]).length;
  element('p', audit, `원작 등록 스킬 ${Object.keys(scenes).length}개 중 ${reviewed}개 검토 기록`);
  element(
    'p',
    audit,
    '동일한 대상·시작 거리에서 반복하고, 영상 프레임과 실측 틱을 함께 기록합니다.',
  );
  const auditCases = [
    ['무기별 평타', fxWeaponCases],
    ['상태이상·보호 사례', fxStatusCases],
    [
      '스플래시·폭발 범위 사례',
      [
        ['플레어 Q·W · 화염구와 화염 폭발', 'flare'],
        ['발렛 Q · 폭발탄환', 'vallet'],
      ],
    ],
    [
      '선딜·애니메이션 사례',
      [
        ['롱샷 R · 관통사격', 'longshot'],
        ['발렛 R · 저격', 'vallet'],
      ],
    ],
  ] as const;
  for (const [title, cases] of auditCases) {
    element('h3', audit, title);
    const group = element('div', audit);
    group.className = 'ui-actions fx-review-case-buttons';
    for (const [label, hero, shield] of cases)
      button(group, label, () => {
        testDistance = 3;
        stance.value = shield ? 'shield' : 'combat';
        selectSubject(hero);
        const measurement = rows.querySelector('details');
        if (measurement) measurement.open = true;
      }).className = 'ui-button ui-button--compact';
  }
  const columns = element('div', section);
  columns.className = 'fx-review-columns';
  for (const label of ['스킬', '원작', '리바이벌']) element('span', columns, label);
  const rows = element('div', section);

  const dialog = element('dialog', shell);
  dialog.className = 'ui-dialog fx-review-dialog';
  dialog.setAttribute('aria-labelledby', 'fx-review-dialog-title');
  const dialogHeader = element('header', dialog);
  dialogHeader.className = 'ui-dialog-header';
  const dialogTitle = element('h2', dialogHeader);
  dialogTitle.id = 'fx-review-dialog-title';
  const form = element('form', dialogHeader);
  form.method = 'dialog';
  const close = element('button', form);
  close.type = 'submit';
  close.autofocus = true;
  setButtonIcon(close, 'close', '닫기');
  const body = element('div', dialog);
  body.className = 'ui-dialog-body';
  const pair = element('div', body);
  pair.className = 'fx-review-pair';
  dialog.addEventListener('close', () => {
    stopAudio();
    pair.replaceChildren();
  });

  const subjects = ['wagon', ...ORIGINAL_HERO_IDS] as const;
  const wagonTitle = '적 보스 · 마차';
  const controls = subjects.map((id) => {
    const label = id === 'wagon' ? wagonTitle : korean[id];
    const control = choiceCard({ value: id, label }, id === subject, () => selectSubject(id));
    control.classList.add('ui-button--compact');
    if (id !== 'wagon') element('small', control, originalCount(id) + '/4');
    heroes.append(control);
    element('option', mobile, label).value = id;
    return { id, control };
  });
  mobile.onchange = () => {
    const selected = subjects.find((id) => id === mobile.value);
    if (selected) selectSubject(selected);
  };
  stance.onchange = render;

  function selectSubject(selected: Subject) {
    subject = selected;
    render();
    panel.scrollTop = 0;
  }

  function renderWagon(target: HTMLElement, enlarge?: () => void) {
    for (const [edition, imageFile, credit] of [
      ['원작', 'original.png', '사용자 제공 캡처'],
      ['리바이벌', 'revival.webp', '게임 렌더러 캡처'],
    ]) {
      const figure = element('figure', target);
      element('h3', figure, edition);
      evidenceFrame(figure, {
        url: assetRoot + 'wagon/' + imageFile,
        alt: `${edition} 마차와 탑승 보스`,
        error: '이미지를 열 수 없음',
        enlarge,
      }).classList.add('fx-review-wagon-frame');
      element('figcaption', figure, credit);
    }
  }

  function render() {
    stopAudio();
    audioStatus.hidden = true;
    const current = subject;
    mobile.value = current;
    for (const { id, control } of controls)
      control.setAttribute('aria-pressed', String(id === current));
    const showingWagon = current === 'wagon';
    actions.hidden = showingWagon;
    audit.hidden = showingWagon;
    columns.hidden = showingWagon;
    originalGuide.hidden = showingWagon;
    rows.replaceChildren();
    if (showingWagon) {
      name.textContent = wagonTitle;
      status.textContent = '마차와 탑승 보스 외형';
      const comparison = element('div', rows);
      comparison.className = 'fx-review-pair';
      renderWagon(comparison, () => {
        dialogTitle.textContent = wagonTitle;
        pair.replaceChildren();
        renderWagon(pair);
        dialog.showModal();
      });
      return;
    }
    const hero = current;
    const shield = hero === 'magnus' && stance.value === 'shield';
    const guide = officialGuides[hero]!;
    const originalNames = shield ? guide.shieldMode! : guide.skills;
    name.textContent = korean[hero];
    status.textContent = '원작 GIF ' + originalCount(hero, shield) + '/4';
    originalGuide.href = 'https://cafe.naver.com/runandraid/' + guide.article;
    stance.hidden = hero !== 'magnus';
    renderMeasurements(hero, shield);
    renderAimAudit(hero, shield, originalNames);
    renderBasicEvidence(hero);
    renderOtherAudio(hero);
    for (const [index, [key, suffix, shieldLabel]] of slots.entries()) {
      const id = sceneId(hero, key, shield);
      const originalTitle = originalNames[index]!;
      const revivalTitle = shield ? korean[shieldLabel] : korean[`${hero}${suffix}`];
      const row = element('section', rows);
      row.className = 'fx-review-row';
      const label = element('div', row);
      element('kbd', label, key);
      element('h3', label, originalTitle);
      const original = scenes[id];
      const assessment = skillAudit[id];
      if (original)
        element(
          'small',
          label,
          assessment ? auditLabels[assessment.status] : '검토 대기',
        ).className = 'fx-review-audit-status';

      const open = () => {
        stopAudio();
        dialogTitle.textContent = `${korean[hero]} · ${key} ${originalTitle}`;
        pair.replaceChildren();
        showClip(pair, 'original', originalTitle, undefined, original);
        showClip(pair, 'revival', revivalTitle);
        dialog.showModal();
      };

      showClip(row, 'original', originalTitle, open, original);
      showClip(row, 'revival', revivalTitle, open);

      function showClip(
        container: HTMLElement,
        side: 'original' | 'revival',
        title: string,
        enlarge?: () => void,
        source?: OriginalScene,
      ) {
        const figure = element('figure', container);
        const edition = side === 'original' ? '원작' : '리바이벌';
        if (!enlarge) element('p', figure, edition);
        if (side === 'original' && !source) {
          element('div', figure, '시전 장면 미확인').className =
            'fx-review-frame fx-review-empty ui-surface ui-surface--recessed';
          return;
        }

        const url = assetRoot + side + '/' + id + '.gif';
        evidenceFrame(figure, {
          url: revision ? url + '?replay=' + revision : url,
          alt: `${korean[hero]} ${edition} ${key} ${title} 시전`,
          error: 'GIF 파일을 열 수 없음',
          enlarge,
        });

        const caption = element('figcaption', figure);
        if (source) {
          const perspective = perspectiveLabel(source);
          if (perspective) element('strong', caption, perspective);
          element('span', caption, source.note);
          if (assessment) element('span', caption, assessment.note);
          if (source.video) originalLink(caption, { video: source.video, start: source.start });
          else element('span', caption, '보관 영상 ' + timestamp(source.start));
        } else if (title !== originalTitle) {
          element('span', caption, title);
        }
        const download = element('a', caption, 'GIF 저장');
        download.href = url;
        download.download = side + '-' + id + '.gif';
        if (side === 'revival') {
          audioButton(
            caption,
            '효과음 재생',
            'revival/' + id + '.mp3',
            `${korean[hero]} ${key} ${title} 리바이벌 효과음`,
          );
        } else if (originalAudioSkills.has(id)) {
          audioButton(
            caption,
            '원작 영상 소리 재생',
            'original-audio/' + id + '.mp3',
            `${korean[hero]} ${key} ${title} 원작 영상 소리`,
          );
          element('span', caption, mutedOriginalAudio.has(id) ? '음성 구간 묵음' : '영상 혼합음');
          if (source) renderAudioPhases(caption, id, source.start);
        } else {
          element(
            'span',
            caption,
            withheldOriginalAudio.has(id) ? '음성 혼입으로 오디오 제외' : '원작 오디오 미확인',
          );
        }
        if (side === 'original')
          renderAdditionalAudio(caption, id, `${korean[hero]} ${key} ${title}`);
      }
    }
  }

  function renderAimAudit(hero: Hero, shield: boolean, skillNames: readonly string[]) {
    const details = element('details', rows);
    details.className = 'fx-review-measurement';
    element('summary', details, '타게팅·논타게팅 입력 대조');
    element(
      'p',
      details,
      '타게팅은 적이나 아군을 지정합니다. 논타게팅은 방향·지점을 고르거나 즉발합니다. 원작의 조준 패드나 발사 후 탄도만으로는 입력을 확정하기 어렵습니다.',
    );
    const scroll = element('div', details);
    scroll.className = 'fx-review-measurement-result';
    const table = element('table', scroll);
    element(
      'caption',
      table,
      `${korean[hero]} 원작과 리바이벌 입력 · 전체 ${Object.keys(aimAudit).length}칸 조사`,
    );
    const headings = element('tr', element('thead', table));
    for (const label of ['스킬', '원작', '리바이벌', '원작 근거'])
      element('th', headings, label).scope = 'col';
    const body = element('tbody', table);
    const live = slots.map(([key], index) => {
      const id = sceneId(hero, key, shield);
      const assessment = aimAudit[id];
      const row = element('tr', body);
      element('th', row, `${key} · ${skillNames[index]}`).scope = 'row';
      element('td', row, assessment ? aimKindLabels[assessment.kind] : '조사 대기');
      const revival = element('td', row, '펼치면 불러옵니다');
      const evidence = element('td', row);
      evidence.className = 'fx-review-aim-evidence';
      if (assessment) {
        element('strong', evidence, aimEvidenceLabels[assessment.confidence]);
        element('p', evidence, assessment.note);
        if (assessment.aimClipStart !== undefined) {
          const clip = element('figure', evidence);
          clip.className = 'fx-review-aim-clip';
          evidenceFrame(clip, {
            url: assetRoot + 'original-aim/' + id + '.gif',
            alt: `${korean[hero]} ${key} 원작 조준에서 시전까지`,
            error: '조준 증적을 가져오지 못했습니다.',
          });
          element('figcaption', clip, '원작 조준 구간 · 0.4배속');
        }
      }
      const source = scenes[id];
      if (source?.video) {
        const perspective = perspectiveLabel(source);
        if (perspective) element('p', evidence, perspective + ' · 시전 입력 미확인');
        originalLink(evidence, {
          video: source.video,
          start: assessment?.aimClipStart ?? source.start,
        });
      }
      return revival;
    });
    let loaded = false;
    details.addEventListener('toggle', async () => {
      if (!details.open || loaded) return;
      loaded = true;
      try {
        const { readFxAimKinds } = await import('./fx-review-measurement.ts');
        const kinds = await readFxAimKinds(hero, shield);
        live.forEach((cell, index) => {
          cell.textContent = kinds[index]!;
        });
      } catch {
        loaded = false;
        live.forEach((cell) => {
          cell.textContent = '입력을 불러오지 못했습니다';
        });
      }
    });
  }

  function renderBasicEvidence(hero: Hero) {
    const samples = fxBasicEvidence.filter((sample) => sample.hero === hero);
    if (!samples.length) return;
    const details = element('details', rows);
    details.className = 'fx-review-measurement';
    element('summary', details, `원작 평타·피격 증적 ${samples.length}개`);
    for (const sample of samples) {
      const grid = element('div', details);
      grid.className = 'fx-review-pair fx-review-basic-pair';
      const figure = element('figure', grid);
      evidenceFrame(figure, {
        url: assetRoot + 'original-basic/' + sample.id + '.gif',
        alt: sample.label,
        error: '평타 증적을 가져오지 못했습니다.',
      });
      const caption = element('figcaption', figure);
      element('strong', caption, `원작 · ${sample.label}`);
      element('span', caption, sample.note);
      originalLink(caption, sample);
      const revival = element('figure', grid);
      const target = hero === 'longshot' || hero === 'jade' ? '마차' : '플레어';
      evidenceFrame(revival, {
        url: assetRoot + 'revival-basic/' + hero + '-basic.gif',
        alt: `리바이벌 평타 · ${target} 피격`,
        error: '평타 실측 영상을 가져오지 못했습니다.',
      });
      element('figcaption', revival, `리바이벌 · ${target} 피격`);
    }
  }

  function renderAudioPhases(parent: HTMLElement, id: string, start: number) {
    const phases = originalAudioPhases[id];
    if (!phases?.length) return;
    const details = element('details', parent);
    details.className = 'fx-review-audio-takes';
    element('summary', details, '장면별 소리 듣기');
    element('p', details, '영상에서 확인한 지점 직전부터 혼합음을 재생합니다.');
    const clips = element('ul', details);
    for (const phase of phases) {
      const item = element('li', clips);
      item.className = 'fx-review-audio-sample';
      const time = timestamp(phase.at);
      audioButton(
        item,
        phase.label + ' ' + time,
        'original-audio/' + id + '.mp3',
        phase.label + ' ' + time + '부터 원작 영상 소리 재생',
        Math.max(0, phase.at - start - 0.08),
      );
    }
  }

  function renderAdditionalAudio(parent: HTMLElement, id: string, title: string) {
    const takes = additionalOriginalAudio[id];
    if (!takes?.length) return;
    const details = element('details', parent);
    details.className = 'fx-review-audio-takes';
    element('summary', details, `추가 녹음 ${takes.length}개`);
    const clips = element('ul', details);
    for (const take of takes) {
      const item = element('li', clips);
      item.className = 'fx-review-audio-sample';
      const time = timestamp(take.start);
      audioButton(item, '재생', 'original-audio/' + take.id + '.mp3', `${title} 추가 녹음 ${time}`);
      if (mutedOriginalAudio.has(take.id)) element('span', item, '음성 구간 묵음');
      originalLink(item, take);
      renderAudioPhases(item, take.id, take.start);
    }
  }

  function renderOtherAudio(hero: Hero) {
    const samples = otherOriginalAudio[hero];
    if (!samples?.length) return;
    const details = element('details', rows);
    details.className = 'fx-review-measurement';
    element('summary', details, '기타 원작 소리');
    element('p', details, '원작 영상의 혼합음입니다.');
    const clips = element('ul', details);
    for (const sample of samples) {
      const item = element('li', clips);
      item.className = 'fx-review-audio-sample';
      element('span', item, sample.title);
      audioButton(
        item,
        '재생',
        'original-audio/' + sample.id + '.mp3',
        `${sample.title} 원작 영상 소리`,
      );
      originalLink(item, sample);
      if (mutedOriginalAudio.has(sample.id)) element('span', item, '음성 구간 묵음');
      renderAudioPhases(item, sample.id, sample.start);
      renderAdditionalAudio(item, sample.id, sample.title);
    }
  }

  function renderMeasurements(hero: Hero, shield: boolean) {
    const details = element('details', rows);
    details.className = 'fx-review-measurement';
    element('summary', details, '리바이벌 피해·범위·타이밍 실측');
    const form = element('form', details);
    form.className = 'ui-actions';
    const label = element('label', form, '대상까지의 시작 거리 (m)');
    const input = element('input', label);
    input.className = 'ui-field';
    input.type = 'number';
    input.min = '0.5';
    input.max = '20';
    input.step = '0.5';
    input.value = String(testDistance);
    input.required = true;
    const measure = element('button', form, '실측');
    measure.type = 'submit';
    measure.className = 'ui-button ui-button--compact';
    const areaCases = fxAreaCases.filter((test) => test.hero === hero);
    element(
      'p',
      details,
      '아이템 없이 정면의 플레어를 6초간 측정합니다. 거리와 반경은 시전 시점의 설정값입니다. 전투 로그는 입력이 승인된 틱을 기준으로 합니다.' +
        (areaCases.length ? ' 피해 경계 표는 측면의 제이드를 추가 배치한 결과입니다.' : ''),
    );
    for (const [key] of slots) {
      const id = sceneId(hero, key, shield);
      const evidence = fxTimingEvidence[id];
      if (!evidence) continue;
      const source = scenes[id];
      element('h3', details, `${key} · 선딜과 효과 프레임`);
      const frameResult = element('div', details);
      frameResult.className = 'fx-review-measurement-result';
      const table = element('table', frameResult);
      element('caption', table, '각 GIF의 0번 프레임부터 센 위치와 기준 프레임 이후 경과 시간');
      const headings = element('tr', element('thead', table));
      for (const label of ['단서', '원작 GIF', '리바이벌 GIF'])
        element('th', headings, label).scope = 'col';
      const body = element('tbody', table);
      for (const [stage, label] of [
        ['anchor', '기준'],
        ['release', '발사 효과'],
        ['outcome', '결과 표시'],
      ] as const) {
        const row = element('tr', body);
        element('th', row, label).scope = 'row';
        for (const clip of [evidence.original, evidence.revival]) {
          const mark = clip[stage];
          const cell = element('td', row);
          if (!mark) {
            cell.textContent = '식별 보류';
            continue;
          }
          const [frame, ms, cue] = mark;
          cell.textContent = `${cue} · ${frame}프레임 · ${stage === 'anchor' ? '기준 0ms' : `+${ms - clip.anchor[1]}ms`}`;
        }
      }
      element('p', details, evidence.note);
      if (source?.video) originalLink(details, { video: source.video, start: source.start });
    }
    const result = element('div', details);
    result.className = 'fx-review-measurement-result';
    result.setAttribute('aria-live', 'polite');
    let measured = false;

    async function run(distance: number) {
      measured = true;
      measure.disabled = true;
      result.textContent = '실측 중…';
      try {
        const { measureFxSkills, measureFxArea } = await import('./fx-review-measurement.ts');
        const [data, areaTests] = await Promise.all([
          measureFxSkills(hero, shield, distance),
          Promise.all(
            areaCases.map(async (test) => ({
              ...test,
              samples: await measureFxArea(test, distance),
            })),
          ),
        ]);
        const table = document.createElement('table');
        element('caption', table, `시작 거리 ${distance} m · ${korean[hero]}`);
        const headings = element('tr', element('thead', table));
        for (const title of [
          '스킬',
          '조준·도달 거리',
          '설정 반경',
          '적중',
          '방어 전 피해',
          '체력 피해',
          '조건',
        ]) {
          element('th', headings, title).scope = 'col';
        }
        const body = element('tbody', table);
        for (const sample of data) {
          const row = element('tr', body);
          element('th', row, sample.skill === 'basic' ? '평타' : slots[sample.skill][0]).scope =
            'row';
          const distanceText = (value: number) => (value ? `${value} m` : '—');
          element('td', row, distanceText(sample.range));
          element('td', row, distanceText(sample.radius));
          for (const value of [sample.hits, sample.rawDamage, sample.hpDamage])
            element('td', row, sample.accepted ? String(value) : '—');
          element('td', row, sample.accepted ? sample.setup || '1회' : '입력 불가 / 사거리 밖');
        }
        const areaTables = document.createElement('div');
        for (const test of areaTests) {
          element('h3', areaTables, test.label);
          element('p', areaTables, test.original);
          const source = scenes[sceneId(hero, slots[test.skill][0], shield)];
          if (source?.video) originalLink(areaTables, { video: source.video, start: source.start });
          const published = element('p', areaTables, test.official + ' ');
          const guideLink = element('a', published, '운영진 스킬표');
          guideLink.href = originalGuide.href;
          guideLink.target = '_blank';
          guideLink.rel = 'noopener noreferrer';
          const area = element('table', areaTables);
          const origin = test.center === 'caster' ? '시전자' : '착탄점';
          element('caption', area, `리바이벌 피해 경계 · ${origin} 기준 · 지상 대상`);
          const headers = element('tr', element('thead', area));
          for (const title of [
            '측면 배치',
            '중심까지 실측 거리',
            test.center === 'caster' ? '정면 대상 HP 피해' : '직격 HP 피해',
            '측면 대상 HP 피해',
          ])
            element('th', headers, title).scope = 'col';
          const probes = element('tbody', area);
          for (const {
            offset,
            impactDistance,
            accepted,
            primaryDamage,
            probeDamage,
          } of test.samples) {
            const row = element('tr', probes);
            element('th', row, `${offset} m`).scope = 'row';
            element(
              'td',
              row,
              impactDistance === undefined ? '—' : `${impactDistance.toFixed(2)} m`,
            );
            element('td', row, accepted ? String(primaryDamage) : '시전 불가');
            element(
              'td',
              row,
              impactDistance === undefined ? '측정 기준 없음' : String(probeDamage),
            );
          }
        }
        const timeline = document.createElement('details');
        element('summary', timeline, '판정 타임라인');
        for (const sample of data) {
          if (!sample.accepted) continue;
          const { tickRate, cues, contacts, conditions } = sample.timing;
          const at = (tick: number) => `${tick}틱·${Math.round((tick / tickRate) * 1000)}ms`;
          element('h3', timeline, sample.skill === 'basic' ? '평타' : slots[sample.skill][0]);
          const stages = element('ul', timeline);
          if (cues.length)
            element(
              'li',
              stages,
              cues
                .map(({ cue, release, arrival }) =>
                  [
                    `연출 신호 ${at(cue)}`,
                    release !== undefined &&
                      `발사·동작 확정 ${at(release)} (신호부터 ${at(release - cue)})`,
                    arrival !== undefined && `이동 도착 ${at(arrival)}`,
                  ]
                    .filter(Boolean)
                    .join(' / '),
                )
                .join(' · '),
            );
          const release = cues.length === 1 ? cues[0]?.release : undefined;
          const firstContact = contacts[0]?.tick;
          if (release !== undefined && firstContact !== undefined && firstContact >= release)
            element('li', stages, `발사·동작 확정 → 첫 피격 ${at(firstContact - release)}`);
          element(
            'li',
            stages,
            contacts.length
              ? contacts
                  .map(
                    ({ tick, numberTick, visual, hp, absorbed }) =>
                      `${impactLabels[visual]} ${at(tick)} · HP −${hp}${absorbed ? ` · 흡수 ${absorbed}` : ''}` +
                      (tick === numberTick
                        ? ' · 피해 숫자 동시'
                        : ` · 피해 숫자 ${at(numberTick)}`),
                  )
                  .join(' / ')
              : '피격 기록 없음',
          );
          for (const { side, effect, from, until } of conditions)
            element(
              'li',
              stages,
              `${side === 'caster' ? '시전자' : '대상'} ${conditionLabels[effect] ?? effect} · ${at(from)} → ${until === undefined ? '측정 종료 시 유지' : at(until)}`,
            );
        }
        const download = document.createElement('button');
        download.type = 'button';
        download.className = 'ui-button ui-button--compact';
        download.textContent = '실측 기록 저장';
        download.onclick = () => {
          const url = URL.createObjectURL(
            new Blob(
              [
                JSON.stringify(
                  { hero, shield, distance, target: 'flare', samples: data, areaTests },
                  null,
                  2,
                ),
              ],
              { type: 'application/json' },
            ),
          );
          const link = document.createElement('a');
          link.href = url;
          link.download = `fx-${hero}${shield ? '-shield' : ''}-${distance}m.json`;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        };
        result.replaceChildren(table, areaTables, timeline, download);
      } catch {
        measured = false;
        result.textContent = '실측 결과를 불러오지 못했습니다.';
      } finally {
        measure.disabled = false;
      }
    }

    details.addEventListener('toggle', () => {
      if (details.open && !measured) void run(testDistance);
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      testDistance = input.valueAsNumber;
      void run(testDistance);
    });
  }

  render();
  return () => {
    stopAudio();
    dialog.close();
  };
}
