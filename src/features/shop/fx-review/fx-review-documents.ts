import type { Skill } from '#game/combat/combat-state.ts';
import { ORIGINAL_HERO_IDS } from '#game/raid/heroes/hero-id.ts';
import { element, uiButton } from '../../../ui/elements.ts';
import { assetRoot, scenes, slots, type Hero } from './fx-evidence.ts';
import { fxCriteria, fxStatusCases, fxWeaponCases } from './fx-review-criteria.ts';

const restorationDocs =
  'https://github.com/NewChoBo/RUN_AND_RAID_babylonjs/blob/main/docs/restoration/';
const documents = [
  ['스킬 대조 및 증적 현황', 'SKILL-FIDELITY-STATUS.md'],
  ['영웅별 스킬 구현도', 'SKILL-COMPLETENESS.md'],
  ['타격 연출·촬영 기록', 'ATTACK-EFFECTS.md'],
] as const;

type ReviewCase = readonly [label: string, hero: Hero, skill?: Skill, shield?: true];
const cases: readonly (readonly [string, readonly ReviewCase[]])[] = [
  ['무기별 평타', fxWeaponCases],
  ['상태이상·보호 사례', fxStatusCases],
  [
    '스플래시·폭발 범위 사례',
    [
      ['해머 Q · 시전자 중심 분쇄', 'hammer', 0],
      ['플레어 Q · 착탄 스플래시', 'flare', 0],
      ['플레어 W · 시전자 중심 폭발', 'flare', 1],
      ['발렛 Q · 폭발탄환', 'vallet', 0],
    ],
  ],
  [
    '선딜·애니메이션 사례',
    [
      ['롱샷 R · 관통사격', 'longshot', 3],
      ['발렛 R · 저격', 'vallet', 3],
    ],
  ],
];

export function mountFxReviewDocuments(
  parent: HTMLElement,
  openCase: (hero: Hero, skill?: Skill, shield?: true) => void,
) {
  const page = element('div', parent);
  page.hidden = true;
  const criteria = element('section', page);
  criteria.className = 'fx-review-measurement';
  element('h3', criteria, '평가 기준');
  const checklist = element('dl', criteria);
  for (const [title, description] of fxCriteria) {
    element('dt', checklist, title);
    element('dd', checklist, description);
  }
  const sceneCount = Object.keys(scenes).length;
  const skillCount = (ORIGINAL_HERO_IDS.length + 1) * slots.length;
  element(
    'p',
    criteria,
    `원작 액티브 ${skillCount}칸 중 영상 등록 ${sceneCount}칸 · 시전 장면 미확인 ${skillCount - sceneCount}칸`,
  );

  const reference = element('section', page);
  reference.className = 'fx-review-measurement';
  element('h3', reference, '관련 문서');
  const links = element('ul', reference);
  for (const [title, file] of documents) {
    const link = element('a', element('li', links), title);
    link.href = restorationDocs + file;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  const examples = element('section', page);
  examples.className = 'fx-review-measurement';
  element('h3', examples, '검증 케이스');
  for (const [title, groupCases] of cases) {
    element('h4', examples, title);
    const group = element('div', examples);
    group.className = 'ui-actions fx-review-case-buttons';
    for (const [label, hero, skill, shield] of groupCases)
      group.append(
        uiButton(label, { variant: 'compact', action: () => openCase(hero, skill, shield) }),
      );
  }

  const impact = element('details', page);
  impact.className = 'fx-review-measurement fx-impact-evidence';
  element('summary', impact, 'Babylon 허수아비 피격 증적');
  const figure = element('figure', impact);
  const image = element('img', figure);
  image.src = assetRoot + 'evidence/babylon-impact-lab-v95.webp';
  image.alt = '둔기, 검기, 화살, 총탄, 화염, 냉기, 번개, 중독, 마법의 허수아비 피격 비교';
  image.loading = 'lazy';
  image.width = 1080;
  image.height = 696;
  element('figcaption', figure, 'Babylon 실험장에서 접촉 2틱 뒤를 같은 조건으로 캡처했습니다.');
  return page;
}
