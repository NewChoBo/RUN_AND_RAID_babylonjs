import { ko } from '#content/locales/ko.ts';
import { officialGuides } from '#content/characters/catalogs/official-guides.ts';
import { characterFace } from '#content/characters/catalogs/character-assets.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import { ORIGINAL_HERO_IDS } from '#game/heroes/hero-id.ts';
import { battleIconIndex, skillIconPath } from '../../combat/skill-icon.ts';
import { element, uiButton } from '../../../ui/elements.ts';
import { dialogHeader } from '../../../ui/dialog.ts';
import { choiceCard } from '../../../ui/touch-picker.ts';
import { shopSkillButton } from '../shop-skill-button.ts';
import { mountFxReviewDocuments } from './fx-review-documents.ts';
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
import type { LoadFxArena } from './fx-arena.ts';
import { mountFxLab } from './fx-lab.ts';
import './fx-review.css';

type Subject = Hero | 'wagon' | 'documents';
type OriginalAudioTake = { id: string; video: string; start: number; duration: number };
type OriginalAudioSample = OriginalAudioTake & { title: string };
type AudioPhase = { at: number; label: string };
const skillClipRevisions: Partial<Record<string, string>> = {
  'kaiken-q': 'crescent-3',
  'kaiken-w': 'crescent-5',
  'swift-q': 'crescent-2',
};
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
  caption: string;
}[] = [
  {
    hero: 'abyss',
    title: '어비스 R 흡인과 피해',
    file: 'babylon-abyss-r-v95.webp',
    alt: '어비스 R의 검은 구체와 흡인 범위 안의 적',
    caption: '왼쪽 위부터 6틱 흡인, 30틱 첫 피해, 60틱 두 번째 피해, 121틱 장판 종료.',
  },
  {
    hero: 'alice',
    title: '앨리스 W 회복',
    file: 'babylon-alice-w-v95.webp',
    alt: '앨리스 W의 청백색 원과 떠오르는 별점, 오른쪽 아래는 아군 회복',
    caption: '왼쪽 위부터 자가 시전 2·10·20틱, 마지막은 아군 시전 10틱 뒤.',
  },
  {
    hero: 'alice',
    title: '앨리스 E 보호막',
    file: 'babylon-alice-e-v95.webp',
    alt: '앨리스의 금백색 보호막을 자신과 아군에게 적용하고 제이드의 청색 보호막으로 교체한 장면',
    caption: '왼쪽 위부터 자신에게 시전, 아군에게 시전, 제이드 보호막으로 교체, 보호막 만료.',
  },
  {
    hero: 'flare',
    title: '플레어 Q 충전과 착탄',
    file: 'babylon-flare-q-v95.webp',
    alt: '플레어 Q의 준비광, 화염구 발사, 불꽃 꼬리와 착탄 지점의 화염',
    caption:
      '왼쪽 위부터 10틱 충전, 14틱 발사, 17틱 비행, 25틱 착탄 효과. 적은 18틱에 피해를 입었다.',
  },
  {
    hero: 'flare',
    title: '플레어 W 화염 폭발',
    file: 'babylon-flare-w-v95.webp',
    alt: '플레어 주변에 금빛 반구가 퍼지고 주황색 바깥 고리가 피해 범위까지 닿는 장면',
    caption:
      '왼쪽 위부터 시전 후 2·6·12·18틱. 바깥 고리는 반경 3m의 피해 경계까지 퍼진다. 적은 시전 다음 틱에 한 번 피해를 입었다.',
  },
  {
    hero: 'flare',
    title: '플레어 E 점화와 지속 피해',
    file: 'babylon-flare-e-v95.webp',
    alt: '플레어가 지정한 적에 붙는 섬광과 불꽃, 첫 피해와 발화 종료',
    caption:
      '왼쪽 위부터 시전 2틱, 지속 불꽃 18틱, 첫 피해 직후 31틱, 발화와 마지막 피격광이 끝난 138틱.',
  },
  {
    hero: 'hammer',
    title: '해머 R 착탄과 지면 충격',
    file: 'babylon-hammer-r-v95.webp',
    alt: '해머 R 비행과 착탄, 금빛 구형 섬광과 도로에 퍼지는 원호',
    caption: '왼쪽 위부터 비행 중, 첫 접촉, 접촉 4틱 뒤의 구체, 접촉 10틱 뒤의 지면 원호.',
  },
  {
    hero: 'freesia',
    title: '프리지아 Q 꽃가루 폭탄',
    file: 'babylon-freesia-q-v95.webp',
    alt: '프리지아 Q의 분홍 지면 고리, 위로 퍼지는 빛점과 첫 중독 피해',
    caption: '왼쪽 위부터 시전 4·12·24틱과 첫 중독 피해가 발생한 30틱.',
  },
  {
    hero: 'freesia',
    title: '프리지아 E 분신과 소멸',
    file: 'babylon-freesia-e-v95.webp',
    alt: '프리지아의 반투명 본체와 분신, 적 시점의 분신, 소멸 섬광과 종료',
    caption: '왼쪽 위부터 프리지아 시점 20틱, 상대 시점 20틱, 폭발 60틱, 연출 종료 71틱.',
  },
  {
    hero: 'freesia',
    title: '프리지아 W 적중과 실명',
    file: 'babylon-freesia-w-v95.webp',
    alt: '발렛 Q의 준비 동작, 프리지아 W 적중, 실명 중의 공격과 실명 만료 후의 피격',
    caption:
      '왼쪽 위부터 발렛 Q 준비 2틱, 프리지아 W 적중 직후 4틱, 실명 중 18틱, 실명 만료 뒤 다시 쏜 Q의 피격 후 108틱.',
  },
  {
    hero: 'freesia',
    title: '프리지아 W 청백색 보호막',
    file: 'babylon-freesia-ward-v95.webp',
    alt: '프리지아 W의 자신과 아군 대상 청백색 구형 보호막과 보호막 만료',
    caption: '왼쪽 위부터 자신에게 시전, 보호막 만료, 아군에게 시전, 아군 보호막 만료.',
  },
  {
    hero: 'longshot',
    title: '롱샷 R 충전과 발사',
    file: 'babylon-longshot-r-v95.webp',
    alt: '롱샷 R의 바람이 모이는 두 장면과 발사 섬광, 바깥으로 퍼지는 원호',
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
const hasShieldMode = (subject: string) => !!officialGuides[subject as Hero]?.shieldMode;
const originalCount = (hero: Hero, shield = false) =>
  slots.filter(([key]) => scenes[sceneId(hero, key, shield)]).length;
export function mountFxReview(panel: HTMLElement, loadArena: LoadFxArena) {
  const shell = element('div', panel);
  shell.className = 'shop-content fx-review';
  const heroes = element('div', shell);
  heroes.className = 'shop-character-list ui-surface ui-surface--recessed';
  heroes.setAttribute('role', 'group');
  heroes.setAttribute('aria-label', '재현율 평가 대상');
  const section = element('section', shell);
  section.className = 'fx-review-main';
  const heading = element('div', section);
  heading.className = 'fx-review-heading';
  const details = element('div', heading);
  const name = element('h2', details);
  name.className = 'shop-selection-name';
  const status = element('span', details);
  status.className = 'shop-selection-caption';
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
  const skills = element('div', section);
  skills.className = 'shop-skill-list ui-actions fx-review-skills';
  skills.setAttribute('role', 'group');
  skills.setAttribute('aria-label', '비교할 스킬');
  const viewport = element('div', section);
  viewport.className = 'fx-review-scroll';
  const comparison = element('section', viewport);
  comparison.id = 'fx-skill-comparison';
  comparison.tabIndex = -1;
  const player = element('audio', shell);
  player.hidden = true;
  player.preload = 'none';
  let playing: { control: HTMLButtonElement; label: string } | undefined;
  const audioStatus = element('p', viewport);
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
  let skill = 0;
  let revision = 0;
  let testDistance = 3;
  const lab = mountFxLab(shell);
  const replay = uiButton('다시 재생', {
    variant: 'compact',
    action: () => {
      revision++;
      renderComparison();
    },
  });
  actions.append(
    uiButton('FX 실험장', { variant: 'compact', action: () => void lab.open() }),
    replay,
  );
  const rows = element('div', viewport);
  const documents = mountFxReviewDocuments(viewport, (hero, slot, shield) => {
    testDistance = 3;
    stance.value = shield ? 'shield' : 'combat';
    selectSubject(hero, slot);
    if (slot === undefined) {
      const measurement = rows.querySelector('details');
      if (measurement) {
        measurement.open = true;
        measurement.querySelector('summary')?.focus();
      }
    } else comparison.focus();
  });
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

  const subjects = ['documents', 'wagon', ...ORIGINAL_HERO_IDS] as const;
  const documentsTitle = '기준/문서';
  const wagonTitle = '적 보스 · 마차';
  const controls = subjects.map((id) => {
    const auxiliary = id === 'documents' || id === 'wagon';
    const label = id === 'documents' ? documentsTitle : id === 'wagon' ? wagonTitle : ko.combat[id];
    const control = choiceCard(
      { value: id, label, image: auxiliary ? undefined : characterFace(id) },
      id === subject,
      () => selectSubject(id),
    );
    control.classList.add('shop-character');
    heroes.append(control);
    return { id, control };
  });
  stance.onchange = () => {
    render();
    viewport.scrollTop = 0;
    section.scrollTop = 0;
  };

  function selectSubject(selected: Subject, slot?: Skill) {
    skill = slot ?? (selected === subject ? skill : 0);
    subject = selected;
    render();
    viewport.scrollTop = 0;
    section.scrollTop = 0;
  }

  function renderWagon(target: HTMLElement, enlarge?: () => void) {
    for (const [edition, imageFile, credit] of [
      ['원작', 'original.png', '사용자 제공 캡처'],
      ['리바이벌', 'revival.webp?v=' + revivalGifRevision, '게임 렌더러 캡처'],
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
    const current = subject;
    for (const { id, control } of controls)
      control.setAttribute('aria-pressed', String(id === current));
    const showingDocuments = current === 'documents';
    const showingHero = !showingDocuments && current !== 'wagon';
    actions.hidden = current === 'wagon';
    stance.hidden = !hasShieldMode(current);
    replay.hidden = !showingHero;
    skills.hidden = !showingHero;
    originalGuide.hidden = !showingHero;
    comparison.hidden = showingDocuments;
    documents.hidden = !showingDocuments;
    rows.replaceChildren();
    renderComparison();
    if (!showingHero) {
      name.textContent = showingDocuments ? documentsTitle : wagonTitle;
      status.textContent = showingDocuments ? '' : '마차와 탑승 보스 외형';
      skills.replaceChildren();
      return;
    }
    const hero = current;
    const shield = hasShieldMode(hero) && stance.value === 'shield';
    const guide = officialGuides[hero]!;
    const originalNames = shield ? guide.shieldMode! : guide.skills;
    name.textContent = ko.combat[hero];
    status.textContent = '원작 장면 ' + originalCount(hero, shield) + '/4';
    skills.replaceChildren(
      ...slots.map(([key], index) => {
        const button = shopSkillButton(
          {
            key,
            name: `${key} · ${originalNames[index]}`,
            icon: skillIconPath(hero, battleIconIndex(hero, index as Skill, shield)),
          },
          () => {
            if (skill === index) return;
            skill = index;
            renderComparison();
            viewport.scrollTop = 0;
            if (section.scrollHeight > section.clientHeight) {
              section.scrollBy({
                top: comparison.getBoundingClientRect().top - section.getBoundingClientRect().top,
              });
              if (button.matches(':focus-visible')) comparison.focus({ preventScroll: true });
            }
          },
        );
        button.setAttribute('aria-controls', comparison.id);
        button.setAttribute('aria-pressed', String(index === skill));
        return button;
      }),
    );
    originalGuide.href = 'https://cafe.naver.com/runandraid/' + guide.article;
    renderFxMeasurements(rows, {
      hero,
      shield,
      distance: testDistance,
      guideUrl: originalGuide.href,
      onDistanceChange: (distance) => (testDistance = distance),
      loadArena,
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
      image.width = 1088;
      image.height = 672;
      element('figcaption', figure, capture.caption);
    }
  }

  function renderComparison() {
    stopAudio();
    audioStatus.hidden = true;
    comparison.replaceChildren();
    comparison.removeAttribute('aria-labelledby');
    if (subject === 'documents') return;
    for (const [index, button] of Array.from(skills.children).entries())
      button.setAttribute('aria-pressed', String(index === skill));
    if (subject === 'wagon') {
      const wagonPair = element('div', comparison);
      wagonPair.className = 'fx-review-pair';
      renderWagon(wagonPair, () => {
        dialogTitle.textContent = wagonTitle;
        pair.replaceChildren();
        renderWagon(pair);
        dialog.showModal();
      });
      return;
    }
    const hero = subject;
    const shield = hasShieldMode(hero) && stance.value === 'shield';
    const guide = officialGuides[hero]!;
    const originalNames = shield ? guide.shieldMode! : guide.skills;
    const [key, suffix, shieldLabel] = slots[skill]!;
    const id = sceneId(hero, key, shield);
    const originalTitle = originalNames[skill]!;
    const revivalTitle = shield ? ko.combat[shieldLabel] : ko.combat[`${hero}${suffix}`];
    const label = element('div', comparison);
    label.className = 'fx-review-clip-heading';
    const title = element('h3', label, `${key} · ${originalTitle}`);
    title.id = 'fx-skill-comparison-title';
    comparison.setAttribute('aria-labelledby', title.id);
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
    const row = element('div', comparison);
    row.className = 'fx-review-pair';

    const open = () => {
      stopAudio();
      dialogTitle.textContent = `${ko.combat[hero]} · ${key} ${originalTitle}`;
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
      element('h4', figure, edition);
      if (side === 'original' && !source) {
        element('div', figure, '시전 장면 미확인').className =
          'fx-review-frame fx-review-empty ui-surface ui-surface--recessed';
        if (assessment) element('figcaption', figure, assessment.note);
        return;
      }

      const archived = source?.archivedFile;
      const url = assetRoot + side + '/' + (archived || id + '.gif');
      const assetRevision = skillClipRevisions[id] ?? revivalGifRevision;
      const clipRevision = side === 'revival' ? assetRevision : archived ? 'blog-capture' : '';
      const versionedUrl = clipRevision ? url + '?v=' + clipRevision : url;
      const linkOnly = source?.sourceUrl && !archived;
      if (source && linkOnly) {
        const external = element('div', figure);
        external.className = 'fx-review-frame fx-review-empty ui-surface ui-surface--recessed';
        originalLink(external, source);
      } else {
        evidenceFrame(figure, {
          url: revision
            ? versionedUrl + (clipRevision ? '&' : '?') + 'replay=' + revision
            : versionedUrl,
          alt: `${ko.combat[hero]} ${edition} ${key} ${title} 시전`,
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
        if (!linkOnly) {
          if (source.video || source.sourceUrl) originalLink(caption, source);
          else element('span', caption, '보관 영상 ' + timestamp(source.start));
        }
      } else {
        if (title !== originalTitle) element('span', caption, title);
        element('span', caption, 'Babylon 경기 · 규칙 95 · 2026.12.05 촬영');
      }
      if (!linkOnly) {
        const download = element('a', caption, 'GIF 저장');
        download.href = versionedUrl;
        download.download = side + '-' + id + '.gif';
      }
      if (side === 'revival') {
        audioButton(
          caption,
          '효과음 재생',
          'revival/' + id + '.mp3',
          `${ko.combat[hero]} ${key} ${title} 리바이벌 효과음`,
        );
      } else if (originalAudioSkills.has(id)) {
        audioButton(
          caption,
          '원작 영상 소리 재생',
          'original-audio/' + id + '.mp3',
          `${ko.combat[hero]} ${key} ${title} 원작 영상 소리`,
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
        renderAdditionalAudio(caption, id, `${ko.combat[hero]} ${key} ${title}`);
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
