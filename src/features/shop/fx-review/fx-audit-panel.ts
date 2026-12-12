import { ko } from '#content/locales/ko.ts';
import { element } from '../../../ui/elements.ts';
import { wagonBasicRecordings } from './fx-review-cases.ts';
import { fxBasicEvidence } from './fx-review-criteria.ts';
import {
  assetRoot,
  evidenceFrame,
  originalLink,
  perspectiveLabel,
  revivalGifRevision,
  sceneId,
  scenes,
  slots,
  type Hero,
} from './fx-evidence.ts';
import originalAimAudit from './original-aim-audit.json' with { type: 'json' };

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
export function renderAimAudit(
  rows: HTMLElement,
  hero: Hero,
  shield: boolean,
  skillNames: readonly string[],
) {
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
    `${ko.combat[hero]} 원작과 리바이벌 입력 · 전체 ${Object.keys(aimAudit).length}칸 조사`,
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
          alt: `${ko.combat[hero]} ${key} 원작 조준에서 시전까지`,
          error: '조준 증적을 가져오지 못했습니다.',
        });
        element('figcaption', clip, '원작 조준 구간 · 0.4배속');
      }
    }
    const source = scenes[id];
    if (source?.video || source?.sourceUrl) {
      const perspective = perspectiveLabel(source);
      if (perspective) element('p', evidence, perspective + ' · 시전 입력 미확인');
      originalLink(evidence, {
        video: source.video,
        sourceUrl: source.sourceUrl,
        start: assessment?.aimClipStart ?? source.start,
      });
    }
    return revival;
  });
  let loaded = false;
  async function showAimKinds() {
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
  }
  details.addEventListener('toggle', () => void showAimKinds());
}

export function renderBasicEvidence(rows: HTMLElement, hero: Hero) {
  const samples = fxBasicEvidence.filter((sample) => sample.hero === hero);
  if (!samples.length) return;
  const details = element('details', rows);
  details.className = 'fx-review-measurement';
  element('summary', details, `원작 평타·피격 증적 ${samples.length}개`);
  for (const sample of samples) {
    const grid = element('div', details);
    grid.className = 'fx-review-pair fx-review-basic-pair';
    const figure = element('figure', grid);
    const clip = 'clip' in sample ? sample.clip : sample.video ? sample.id + '.gif' : undefined;
    if (clip)
      evidenceFrame(figure, {
        url: assetRoot + 'original-basic/' + clip,
        alt: sample.label,
        error: '평타 증적을 가져오지 못했습니다.',
      });
    const caption = element('figcaption', figure);
    element('strong', caption, `원작 · ${sample.label}`);
    element('span', caption, sample.note);
    originalLink(caption, sample);
    const revival = element('figure', grid);
    const target = wagonBasicRecordings.includes(hero) ? '마차' : '적 주자';
    const file = 'revival-basic/' + hero + '-basic.gif?v=' + revivalGifRevision;
    evidenceFrame(revival, {
      url: assetRoot + file,
      alt: `리바이벌 평타 · ${target} 피격`,
      error: '평타 실측 영상을 가져오지 못했습니다.',
    });
    element('figcaption', revival, `리바이벌 · ${target} 피격`);
  }
}
