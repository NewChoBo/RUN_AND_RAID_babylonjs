import { ko } from '#content/locales/ko.ts';
import { element, uiButton } from '../../../ui/elements.ts';
import {
  conditionLabels,
  fxAreaCases,
  fxTimingEvidence,
  impactLabels,
} from './fx-review-criteria.ts';
import { originalLink, sceneId, scenes, slots, type Hero } from './fx-evidence.ts';
import type { LoadFxArena } from './fx-arena.ts';

export function renderFxMeasurements(
  rows: HTMLElement,
  {
    hero,
    shield,
    distance,
    guideUrl,
    onDistanceChange,
    loadArena,
  }: {
    hero: Hero;
    shield: boolean;
    distance: number;
    guideUrl: string;
    onDistanceChange: (distance: number) => void;
    loadArena: LoadFxArena;
  },
) {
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
  input.value = String(distance);
  input.required = true;
  const measure = uiButton('실측', { variant: 'compact' });
  measure.type = 'submit';
  form.append(measure);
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
  let requestedDistance = distance;

  async function run(distance: number) {
    measured = true;
    measure.disabled = true;
    result.textContent = '실측 중…';
    try {
      const [{ measureFxSkills, measureFxArea }, arena] = await Promise.all([
        import('./fx-review-measurement.ts'),
        loadArena(),
      ]);
      const [data, areaTests] = await Promise.all([
        measureFxSkills(hero, shield, distance, arena),
        Promise.all(
          areaCases.map(async (test) => ({
            ...test,
            samples: await measureFxArea(test, distance, arena),
          })),
        ),
      ]);
      const table = document.createElement('table');
      element('caption', table, `시작 거리 ${distance} m · ${ko.combat[hero]}`);
      const headings = element('tr', element('thead', table));
      for (const title of [
        '스킬',
        '조준·도달 거리',
        '효과 반경',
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
        if ('additionalScene' in test) originalLink(areaTables, test.additionalScene);
        const published = element('p', areaTables, test.official + ' ');
        const guideLink = element('a', published, '운영진 스킬표');
        guideLink.href = guideUrl;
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
          element('td', row, impactDistance === undefined ? '—' : `${impactDistance.toFixed(2)} m`);
          element('td', row, accepted ? String(primaryDamage) : '시전 불가');
          element('td', row, impactDistance === undefined ? '측정 기준 없음' : String(probeDamage));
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
                    (tick === numberTick ? ' · 피해 숫자 동시' : ` · 피해 숫자 ${at(numberTick)}`),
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
      const download = uiButton('실측 기록 저장', { variant: 'compact' });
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
    if (details.open && !measured) void run(requestedDistance);
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    requestedDistance = input.valueAsNumber;
    onDistanceChange(requestedDistance);
    void run(requestedDistance);
  });
}
