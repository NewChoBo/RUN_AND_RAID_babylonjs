import { korean } from '#content/locales/ko/run-and-raid.ts';
import { officialGuides } from '#content/raid/catalogs/official-guides.ts';
import { ORIGINAL_HERO_IDS } from '#game/raid/heroes/hero-id.ts';
import { button, element } from '../../../ui/elements.ts';
import { setButtonIcon } from '../../../ui/icons.ts';
import { choiceCard } from '../../../ui/touch-picker.ts';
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
  button(actions, '다시 재생', () => {
    revision++;
    render();
  }).className = 'ui-button ui-button--compact';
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

  render();
  return () => {
    stopAudio();
    dialog.close();
  };
}
