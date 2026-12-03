import { ko } from '#content/locales/ko.ts';
import { officialGuides } from '#content/characters/catalogs/official-guides.ts';
import { ORIGINAL_HERO_IDS } from '#game/raid/heroes/hero-id.ts';
import { element, uiButton } from '../../../ui/elements.ts';
import { dialogHeader } from '../../../ui/dialog.ts';
import { choiceCard } from '../../../ui/touch-picker.ts';
import { fxCriteria, fxStatusCases, fxWeaponCases } from './fx-review-criteria.ts';
import originalAudio from './original-audio.json' with { type: 'json' };
import originalAudit from './original-skill-audit.json' with { type: 'json' };
import {
  assetRoot,
  evidenceFrame,
  originalLink,
  perspectiveLabel,
  revivalGifRevision,
  sceneId,
  scenes,
  slots,
  timestamp,
  type Hero,
  type OriginalScene,
} from './fx-evidence.ts';
import { renderAimAudit, renderBasicEvidence } from './fx-audit-panel.ts';
import { renderFxMeasurements } from './fx-measurements-panel.ts';
import { mountFxLab } from './fx-lab.ts';
import './fx-review.css';

type Subject = Hero | 'wagon';
type OriginalAudioTake = { id: string; video: string; start: number; duration: number };
type OriginalAudioSample = OriginalAudioTake & { title: string };
type AudioPhase = { at: number; label: string };
const auditLabels = {
  matched: '주요 장면 대응',
  difference: '차이 확인',
  evidence: '추가 증적 필요',
  updated: '리바이벌 개선 반영',
} as const;
const skillAudit: Partial<Record<string, { status: keyof typeof auditLabels; note: string }>> =
  originalAudit as Record<string, { status: keyof typeof auditLabels; note: string }>;
const currentEvidence: readonly {
  hero: Hero;
  title: string;
  file: string;
  alt: string;
  height: number;
  caption: string;
}[] = [
  {
    hero: 'abyss',
    title: '어비스 R 흡인과 피해',
    file: 'babylon-abyss-r-v87.webp',
    alt: '어비스 R의 보라색 장판과 안쪽 피해 원, 구체에 다가가는 적',
    height: 644,
    caption: '왼쪽 위부터 6틱 흡인, 30틱 첫 피해, 60틱 뒤따라 들어온 적의 피해, 121틱 장판 종료.',
  },
  {
    hero: 'alice',
    title: '앨리스 W 회복',
    file: 'babylon-alice-w-v86.webp',
    alt: '앨리스 W의 청백색 원과 떠오르는 별점, 오른쪽 아래는 아군 회복',
    height: 644,
    caption: '왼쪽 위부터 자가 시전 2·10·20틱, 마지막은 아군 시전 10틱 뒤.',
  },
  {
    hero: 'alice',
    title: '앨리스 E 보호막',
    file: 'babylon-alice-e-v86.webp',
    alt: '앨리스의 금백색 보호막을 자신과 아군에게 적용하고 제이드의 청색 보호막으로 교체한 장면',
    height: 644,
    caption: '왼쪽 위부터 자신에게 시전, 아군에게 시전, 제이드 보호막으로 교체, 보호막 만료.',
  },
  {
    hero: 'flare',
    title: '플레어 Q 충전과 착탄',
    file: 'babylon-flare-q-v89.webp',
    alt: '플레어 Q의 준비광, 화염구 발사, 불꽃 꼬리와 착탄 지점의 화염',
    height: 644,
    caption:
      '왼쪽 위부터 11틱 충전, 14틱 발사 직후, 17틱 비행, 29틱 착탄 직후. 두 적은 26틱에 피해를 입었다.',
  },
  {
    hero: 'flare',
    title: '플레어 W 화염 폭발',
    file: 'babylon-flare-w-v89.webp',
    alt: '플레어 주변에 금빛 반구와 주황색 불꽃이 퍼진 뒤 바닥 잔광이 사라지는 장면',
    height: 644,
    caption: '왼쪽 위부터 시전 3·8·16·23틱. 두 적은 1틱에 한 번씩 피해를 입었다.',
  },
  {
    hero: 'flare',
    title: '플레어 E 점화와 지속 피해',
    file: 'babylon-flare-e-v89.webp',
    alt: '플레어가 지정한 적에 붙는 섬광과 불꽃, 첫 피해와 발화 종료',
    height: 644,
    caption:
      '왼쪽 위부터 시전 2틱, 지속 불꽃 18틱, 첫 피해 직후 31틱, 발화와 마지막 피격광이 끝난 138틱.',
  },
  {
    hero: 'hammer',
    title: '해머 R 착탄과 지면 충격',
    file: 'babylon-hammer-r-v86.webp',
    alt: '해머 R 비행과 착탄, 금빛 구형 섬광과 도로에 퍼지는 원호',
    height: 644,
    caption: '왼쪽 위부터 비행 중, 첫 접촉, 접촉 4틱 뒤의 구체, 접촉 10틱 뒤의 지면 원호.',
  },
  {
    hero: 'freesia',
    title: '프리지아 Q 꽃가루 폭탄',
    file: 'babylon-freesia-q-v87.webp',
    alt: '프리지아 Q의 분홍 지면 고리, 위로 퍼지는 빛점과 첫 중독 피해',
    height: 644,
    caption: '왼쪽 위부터 시전 4·12·24틱과 첫 중독 피해가 발생한 30틱.',
  },
  {
    hero: 'freesia',
    title: '프리지아 E 분신과 소멸',
    file: 'babylon-freesia-e-v88.webp',
    alt: '프리지아의 반투명 본체와 분신, 적 시점의 분신, 소멸 섬광과 종료',
    height: 644,
    caption: '왼쪽 위부터 프리지아 시점 20틱, 상대 시점 20틱, 폭발 60틱, 연출 종료 71틱.',
  },
  {
    hero: 'freesia',
    title: '프리지아 W 적중과 실명',
    file: 'babylon-freesia-w-v89.webp',
    alt: '발렛의 첫 탄환, 프리지아 W의 분홍 섬광, 실명 중 빗나간 Q, 실명이 끝난 뒤의 적중',
    height: 644,
    caption:
      '왼쪽 위부터 발렛 Q 발사 0틱, 프리지아 W 단독 적중 1틱, 실명 중 9틱, 실명 만료 후 84틱.',
  },
  {
    hero: 'freesia',
    title: '프리지아 W 청백색 보호막',
    file: 'babylon-freesia-ward-v89.webp',
    alt: '프리지아 W의 자신과 아군 대상 청백색 구형 보호막과 보호막 만료',
    height: 644,
    caption: '왼쪽 위부터 자신에게 시전, 보호막 만료, 아군에게 시전, 아군 보호막 만료.',
  },
  {
    hero: 'longshot',
    title: '롱샷 R 충전과 발사',
    file: 'babylon-longshot-r-v86.webp',
    alt: '롱샷 R의 바람이 모이는 두 장면과 발사 섬광, 바깥으로 퍼지는 원호',
    height: 644,
    caption: '왼쪽 위부터 충전 9틱·28틱, 발사 30틱, 발사 뒤 35틱.',
  },
];
const originalAudioSkills = new Set<string>(originalAudio.skills);
const mutedOriginalAudio = new Set<string>(originalAudio.muted);
const withheldOriginalAudio = new Set<string>(originalAudio.withheldSkills);
const otherOriginalAudio: Partial<Record<Hero, readonly OriginalAudioSample[]>> =
  originalAudio.other;
const additionalOriginalAudio: Partial<Record<string, readonly OriginalAudioTake[]>> =
  originalAudio.additional;
const originalAudioPhases: Partial<Record<string, readonly AudioPhase[]>> = originalAudio.phases;
const originalCount = (hero: Hero, shield = false) =>
  slots.filter(([key]) => scenes[sceneId(hero, key, shield)]).length;
export function mountFxReview(panel: HTMLElement) {
  const shell = element('div', panel);
  shell.className = 'fx-review';
  const layout = element('div', shell);
  layout.className = 'fx-review-layout';
  const heroes = element('nav', layout);
  heroes.setAttribute('aria-label', '재현율 평가 대상');
  element('p', heroes, '영웅 · 원작 장면');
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
    const sound = uiButton(label, {
      variant: 'compact',
      action: () => void playAudio(sound, assetRoot + url, offset),
    });
    sound.setAttribute('aria-pressed', 'false');
    sound.setAttribute('aria-label', description);
    parent.append(sound);
  }

  let subject: Subject = ORIGINAL_HERO_IDS[0];
  let revision = 0;
  let testDistance = 3;
  const lab = mountFxLab(shell);
  actions.append(
    uiButton('FX 실험장', { variant: 'compact', action: () => void lab.open() }),
    uiButton('다시 재생', {
      variant: 'compact',
      action: () => {
        revision++;
        render();
      },
    }),
  );
  const audit = element('details', section);
  audit.className = 'fx-review-measurement';
  element('summary', audit, '반복 비교 기준과 검증 케이스');
  const checklist = element('dl', audit);
  for (const [title, description] of fxCriteria) {
    element('dt', checklist, title);
    element('dd', checklist, description);
  }
  const sceneCount = Object.keys(scenes).length;
  const skillCount = (ORIGINAL_HERO_IDS.length + 1) * slots.length;
  element(
    'p',
    audit,
    `원작 액티브 ${skillCount}칸 중 영상 등록 ${sceneCount}칸 · 시전 장면 미확인 ${skillCount - sceneCount}칸`,
  );
  element(
    'p',
    audit,
    '동일한 대상·시작 거리에서 반복하고, 영상 프레임과 실측 틱을 함께 기록합니다.',
  );
  const impactEvidence = element('details', section);
  impactEvidence.className = 'fx-review-measurement fx-impact-evidence';
  element('summary', impactEvidence, 'Babylon 허수아비 피격 증적');
  const impactFigure = element('figure', impactEvidence);
  const impactImage = element('img', impactFigure);
  impactImage.src = assetRoot + 'evidence/babylon-impact-lab.webp';
  impactImage.alt = '둔기, 검기, 화살, 총탄, 화염, 냉기, 번개, 중독, 마법의 허수아비 피격 비교';
  impactImage.loading = 'lazy';
  impactImage.width = 1080;
  impactImage.height = 684;
  element(
    'figcaption',
    impactFigure,
    'Babylon 실험장에서 접촉 2틱 뒤를 같은 조건으로 캡처했습니다.',
  );
  const auditCases = [
    ['무기별 평타', fxWeaponCases],
    ['상태이상·보호 사례', fxStatusCases],
    [
      '스플래시·폭발 범위 사례',
      [
        ['해머 Q · 시전자 중심 분쇄', 'hammer'],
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
      group.append(
        uiButton(label, {
          variant: 'compact',
          action: () => {
            testDistance = 3;
            stance.value = shield ? 'shield' : 'combat';
            selectSubject(hero);
            const measurement = rows.querySelector('details');
            if (measurement) measurement.open = true;
          },
        }),
      );
  }
  const columns = element('div', section);
  columns.className = 'fx-review-columns';
  for (const label of ['스킬', '원작', '리바이벌']) element('span', columns, label);
  const rows = element('div', section);

  const dialog = element('dialog', shell);
  dialog.className = 'ui-dialog fx-review-dialog';
  const { heading: dialogTitle } = dialogHeader(dialog, '', {
    titleId: 'fx-review-dialog-title',
    autofocusClose: true,
  });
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
    const label = id === 'wagon' ? wagonTitle : ko.raid[id];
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
    name.textContent = ko.raid[hero];
    status.textContent = '원작 장면 ' + originalCount(hero, shield) + '/4';
    originalGuide.href = 'https://cafe.naver.com/runandraid/' + guide.article;
    stance.hidden = hero !== 'magnus';
    renderFxMeasurements(rows, {
      hero,
      shield,
      distance: testDistance,
      guideUrl: originalGuide.href,
      onDistanceChange: (distance) => (testDistance = distance),
    });
    renderAimAudit(rows, hero, shield, originalNames);
    renderBasicEvidence(rows, hero);
    renderOtherAudio(hero);
    for (const capture of currentEvidence) {
      if (capture.hero !== hero) continue;
      const evidence = element('details', rows);
      evidence.className = 'fx-review-measurement fx-impact-evidence';
      element('summary', evidence, 'Babylon · ' + capture.title);
      const figure = element('figure', evidence);
      const image = element('img', figure);
      image.src = assetRoot + 'evidence/' + capture.file;
      image.alt = capture.alt;
      image.loading = 'lazy';
      image.width = 1084;
      image.height = capture.height;
      element('figcaption', figure, capture.caption);
    }
    for (const [index, [key, suffix, shieldLabel]] of slots.entries()) {
      const id = sceneId(hero, key, shield);
      const originalTitle = originalNames[index]!;
      const revivalTitle = shield ? ko.raid[shieldLabel] : ko.raid[`${hero}${suffix}`];
      const row = element('section', rows);
      row.className = 'fx-review-row';
      const label = element('div', row);
      element('kbd', label, key);
      element('h3', label, originalTitle);
      const original = scenes[id];
      const assessment = skillAudit[id];
      element(
        'small',
        label,
        original
          ? assessment
            ? auditLabels[assessment.status]
            : '검토 대기'
          : '원작 시전 장면 미확인',
      ).className = 'fx-review-audit-status';

      const open = () => {
        stopAudio();
        dialogTitle.textContent = `${ko.raid[hero]} · ${key} ${originalTitle}`;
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
          if (assessment) element('figcaption', figure, assessment.note);
          return;
        }

        const url = assetRoot + side + '/' + id + '.gif';
        const versionedUrl = side === 'revival' ? url + '?v=' + revivalGifRevision : url;
        if (source?.sourceUrl) {
          const external = element('div', figure);
          external.className = 'fx-review-frame fx-review-empty ui-surface ui-surface--recessed';
          originalLink(external, source);
        } else {
          evidenceFrame(figure, {
            url: revision
              ? versionedUrl + (side === 'revival' ? '&' : '?') + 'replay=' + revision
              : versionedUrl,
            alt: `${ko.raid[hero]} ${edition} ${key} ${title} 시전`,
            error: 'GIF 파일을 열 수 없음',
            enlarge,
          });
        }

        const caption = element('figcaption', figure);
        if (source) {
          const perspective = perspectiveLabel(source);
          if (perspective) element('strong', caption, perspective);
          element('span', caption, source.note);
          if (assessment) element('span', caption, assessment.note);
          if (!source.sourceUrl) {
            if (source.video) originalLink(caption, source);
            else element('span', caption, '보관 영상 ' + timestamp(source.start));
          }
        } else {
          if (title !== originalTitle) element('span', caption, title);
          element('span', caption, 'Babylon 경기 · 규칙 89');
        }
        if (!source?.sourceUrl) {
          const download = element('a', caption, 'GIF 저장');
          download.href = versionedUrl;
          download.download = side + '-' + id + '.gif';
        }
        if (side === 'revival') {
          audioButton(
            caption,
            '효과음 재생',
            'revival/' + id + '.mp3',
            `${ko.raid[hero]} ${key} ${title} 리바이벌 효과음`,
          );
        } else if (originalAudioSkills.has(id)) {
          audioButton(
            caption,
            '원작 영상 소리 재생',
            'original-audio/' + id + '.mp3',
            `${ko.raid[hero]} ${key} ${title} 원작 영상 소리`,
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
          renderAdditionalAudio(caption, id, `${ko.raid[hero]} ${key} ${title}`);
      }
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

  render();
  return () => {
    stopAudio();
    lab.close();
    dialog.close();
  };
}
