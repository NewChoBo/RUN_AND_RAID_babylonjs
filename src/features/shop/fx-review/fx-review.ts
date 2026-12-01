import { korean } from '#content/locales/ko/run-and-raid.ts';
import { officialGuides } from '#content/raid/catalogs/official-guides.ts';
import { ORIGINAL_HERO_IDS } from '#game/raid/heroes/hero-id.ts';
import { button, element } from '../../../ui/elements.ts';
import { setButtonIcon } from '../../../ui/icons.ts';
import { choiceCard } from '../../../ui/touch-picker.ts';
import {
  conditionLabels,
  fxCriteria,
  fxStatusCases,
  fxWeaponCases,
  impactLabels,
} from './fx-review-criteria.ts';
import originals from './original-scenes.json' with { type: 'json' };
import './fx-review.css';

type Hero = (typeof ORIGINAL_HERO_IDS)[number];
type Subject = Hero | 'wagon';
type OriginalScene = { video: string | null; start: number; duration: number; note: string };
const scenes: Partial<Record<string, OriginalScene>> = originals;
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
  let playing: { control: HTMLButtonElement } | undefined;
  const audioStatus = element('p', section);
  audioStatus.setAttribute('role', 'status');
  audioStatus.hidden = true;

  function stopAudio() {
    player.pause();
    if (playing) {
      playing.control.textContent = '효과음 재생';
      playing.control.setAttribute('aria-pressed', 'false');
      playing = undefined;
    }
  }

  player.addEventListener('ended', stopAudio);

  async function playAudio(control: HTMLButtonElement, url: string) {
    const toggleOff = playing?.control === control;
    stopAudio();
    audioStatus.hidden = true;
    if (toggleOff) return;
    const selection = { control };
    playing = selection;
    control.textContent = '효과음 정지';
    control.setAttribute('aria-pressed', 'true');
    player.src = url;
    try {
      await player.play();
    } catch {
      if (playing !== selection) return;
      stopAudio();
      audioStatus.textContent = '효과음을 재생할 수 없습니다.';
      audioStatus.hidden = false;
    }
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
  element(
    'p',
    audit,
    '동일한 대상·시작 거리에서 반복하고, 영상 프레임과 실측 틱을 함께 기록합니다.',
  );
  for (const [title, cases] of [
    ['무기별 평타', fxWeaponCases],
    ['상태이상·보호 사례', fxStatusCases],
  ] as const) {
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
          element('span', caption, source.note);
          const time = timestamp(source.start);
          if (source.video) {
            const link = element('a', caption, '원본 ' + time);
            link.href = `https://www.youtube.com/watch?v=${source.video}&t=${Math.floor(source.start)}s`;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
          } else element('span', caption, '보관 영상 ' + time);
        } else if (title !== originalTitle) {
          element('span', caption, title);
        }
        const download = element('a', caption, 'GIF 저장');
        download.href = url;
        download.download = side + '-' + id + '.gif';
        if (side === 'revival') {
          const sound = button(caption, '효과음 재생', () => {
            void playAudio(sound, assetRoot + 'revival/' + id + '.mp3');
          });
          sound.className = 'ui-button ui-button--compact';
          sound.setAttribute('aria-pressed', 'false');
          sound.setAttribute('aria-label', `${korean[hero]} ${key} ${title} 효과음`);
        } else {
          element('span', caption, '원작 효과음 미확인');
        }
      }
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
    element(
      'p',
      details,
      '아이템 없이 정면의 플레어를 6초간 측정합니다. 거리와 반경은 시전 시점의 조준 설정값입니다. 타임라인은 전투 로그의 시점이며 화면의 첫 이펙트 프레임은 영상에서 측정합니다.',
    );
    const result = element('div', details);
    result.className = 'fx-review-measurement-result';
    result.setAttribute('aria-live', 'polite');
    let measured = false;

    async function run(distance: number) {
      measured = true;
      measure.disabled = true;
      result.textContent = '실측 중…';
      try {
        const { measureFxSkills } = await import('./fx-review-measurement.ts');
        const data = await measureFxSkills(hero, shield, distance);
        const table = document.createElement('table');
        element('caption', table, `시작 거리 ${distance} m · ${korean[hero]}`);
        const headings = element('tr', element('thead', table));
        for (const title of [
          '스킬',
          '사거리',
          '반경',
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
                    release !== undefined && `발사·동작 확정 ${at(release)}`,
                    arrival !== undefined && `이동 도착 ${at(arrival)}`,
                  ]
                    .filter(Boolean)
                    .join(' / '),
                )
                .join(' · '),
            );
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
              [JSON.stringify({ hero, shield, distance, target: 'flare', samples: data }, null, 2)],
              { type: 'application/json' },
            ),
          );
          const link = document.createElement('a');
          link.href = url;
          link.download = `fx-${hero}${shield ? '-shield' : ''}-${distance}m.json`;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        };
        result.replaceChildren(table, timeline, download);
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
