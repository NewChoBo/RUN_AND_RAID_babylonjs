import { korean } from '#content/locales/ko/run-and-raid.ts';
import { officialGuides } from '#content/raid/catalogs/official-guides.ts';
import { ORIGINAL_HERO_IDS } from '#game/raid/heroes/hero-id.ts';
import { button, element } from '../../../ui/elements.ts';
import originals from './original-scenes.json' with { type: 'json' };
import './fx-review.css';

type Hero = (typeof ORIGINAL_HERO_IDS)[number];
type OriginalScene = { video: string | null; start: number; duration: number; note: string };
const scenes: Partial<Record<string, OriginalScene>> = originals;
const slots = [
  ['Q', 'Pulse', 'magnusCharge'],
  ['W', 'Bolt', 'magnusTaunt'],
  ['E', 'Field', 'magnusCry'],
  ['R', 'Fury', 'magnusBattle'],
] as const;

const captureRevision = '37367ec';
const assetRoot = import.meta.env.BASE_URL + 'assets/raid/skill-fx/';
const sceneId = (hero: Hero, key: string, shield: boolean) =>
  hero + (shield ? '-shield-' : '-') + key.toLowerCase();
const originalCount = (hero: Hero, shield = false) =>
  slots.filter(([key]) => scenes[sceneId(hero, key, shield)]).length;
const timestamp = (time: number) =>
  Math.floor(time / 60) + ':' + (time % 60).toFixed(2).padStart(5, '0');

export function mountFxReview(panel: HTMLElement) {
  const shell = element('div', panel);
  shell.className = 'fx-review';
  const header = element('header', shell);
  element('h1', header, '스킬 FX 비교');
  const basicCount = ORIGINAL_HERO_IDS.length * slots.length;
  const sourceCount = ORIGINAL_HERO_IDS.reduce((sum, hero) => sum + originalCount(hero), 0);
  element(
    'p',
    header,
    `영웅 ${ORIGINAL_HERO_IDS.length}명 · 원작 ${sourceCount}/${basicCount} · 리바이벌 ${basicCount}/${basicCount} + 방패 모드 4`,
  );
  element('p', header, `리바이벌 ${captureRevision} · 기본 외형 시전 장면`);
  const layout = element('div', shell);
  layout.className = 'fx-review-layout';
  const heroes = element('nav', layout);
  heroes.setAttribute('aria-label', '영웅 목록');
  element('p', heroes, '영웅 · 원작 GIF');
  const section = element('section', layout);
  const mobile = element('select', section);
  mobile.className = 'fx-review-mobile';
  mobile.setAttribute('aria-label', '영웅');
  const heading = element('div', section);
  heading.className = 'fx-review-heading';
  const details = element('div', heading);
  const name = element('h2', details);
  const status = element('p', details);
  const originalGuide = element('a', details, '운영진 스킬표');
  originalGuide.target = '_blank';
  originalGuide.rel = 'noopener noreferrer';
  const actions = element('div', heading);
  const stance = element('select', actions);
  stance.setAttribute('aria-label', '매그너스 모드');
  element('option', stance, '전투 모드').value = 'combat';
  element('option', stance, '방패 모드').value = 'shield';

  let hero: Hero = ORIGINAL_HERO_IDS[0];
  let revision = 0;
  button(actions, '다시 재생', () => {
    revision++;
    render();
  });
  const columns = element('div', section);
  columns.className = 'fx-review-columns';
  for (const label of ['스킬', '원작', '리바이벌']) element('span', columns, label);
  const rows = element('div', section);

  const dialog = element('dialog', shell);
  dialog.setAttribute('aria-labelledby', 'fx-review-dialog-title');
  const dialogHeader = element('header', dialog);
  const dialogTitle = element('h3', dialogHeader);
  dialogTitle.id = 'fx-review-dialog-title';
  const form = element('form', dialogHeader);
  form.method = 'dialog';
  element('button', form, '닫기');
  const pair = element('div', dialog);
  pair.className = 'fx-review-pair';
  dialog.addEventListener('close', () => pair.replaceChildren());

  const controls = ORIGINAL_HERO_IDS.map((id) => {
    const control = button(heroes, korean[id], () => selectHero(id));
    element('small', control, originalCount(id) + '/4');
    element('option', mobile, korean[id]).value = id;
    return { id, control };
  });
  mobile.onchange = () => {
    const selected = ORIGINAL_HERO_IDS.find((id) => id === mobile.value);
    if (selected) selectHero(selected);
  };
  stance.onchange = render;

  function selectHero(selected: Hero) {
    hero = selected;
    render();
    panel.scrollTop = 0;
  }

  function render() {
    const shield = hero === 'magnus' && stance.value === 'shield';
    const guide = officialGuides[hero]!;
    const originalNames = shield ? guide.shieldMode! : guide.skills;
    name.textContent = korean[hero];
    status.textContent = '원작 GIF ' + originalCount(hero, shield) + '/4';
    originalGuide.href = 'https://cafe.naver.com/runandraid/' + guide.article;
    stance.hidden = hero !== 'magnus';
    mobile.value = hero;
    for (const { id, control } of controls)
      control.setAttribute('aria-current', String(id === hero));

    rows.replaceChildren();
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
          element('div', figure, '시전 장면 미확인').className = 'fx-review-empty';
          return;
        }

        const url = assetRoot + side + '/' + id + '.gif';
        const frame = enlarge ? button(figure, '', enlarge) : element('div', figure);
        frame.className = 'fx-review-frame';
        if (enlarge) frame.setAttribute('aria-label', `${edition} ${key} ${title} 확대`);
        const image = element('img', frame);
        image.alt = `${korean[hero]} ${edition} ${key} ${title} 시전`;
        image.decoding = 'async';
        if (enlarge) image.loading = 'lazy';
        image.src = revision ? url + '?replay=' + revision : url;
        image.onerror = () => {
          frame.className = 'fx-review-empty';
          frame.textContent = 'GIF 파일을 열 수 없음';
        };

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
      }
    }
  }

  render();
  return () => dialog.close();
}
