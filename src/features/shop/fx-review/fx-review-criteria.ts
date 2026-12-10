import type { CombatAttackVisual } from '#content/combat/attack-effects.ts';

export const fxCriteria = [
  ['무기·속성별 피격', '평타와 스킬을 구분하고 접촉 위치, 섬광, 타격음, 피격 자세를 확인합니다.'],
  ['상태이상·보호', '적용·해제 시점과 머리 위·발밑·HUD 표시, 중첩과 면역 시 표시를 비교합니다.'],
  [
    '선딜·애니메이션 싱크',
    '입력 또는 충전 바와 첫 시전 자세를 기록합니다. 시전 자세 → 첫 효과 → 발사·착지 사이의 프레임 간격을 비교합니다.',
  ],
  [
    '시전·피해 타이밍',
    '발사·착지 → 피격광 → HP 감소·피해 숫자·효과음의 간격을 기록합니다. 대상과 시작 거리를 맞춥니다.',
  ],
  [
    '사거리·스플래시·폭발 범위',
    '시전 사거리와 효과 중심을 따로 기록합니다. 직격 대상과 주변 대상의 피격을 구분하고, 연출 경계와 실제 피해 경계를 각각 확인합니다.',
  ],
  ['반복·가독성', '연타와 지속 피해의 간격, 여러 효과가 겹치거나 취소될 때의 표시를 확인합니다.'],
] as const;

export const fxAreaCases = [
  {
    hero: 'flare',
    skill: 0,
    label: '플레어 Q · 착탄 스플래시',
    center: 'impact',
    offsets: [1, 1.3, 1.5, 2],
    official:
      '운영진 스킬표는 사거리 20m, 광역 피해 범위 3m로 표기합니다. 범위는 지름으로 읽습니다.',
    original:
      'GIF 5~7번에서 마차 앞 착탄이 보입니다. 뒤이어 시전자 중심의 폭발이 겹칩니다. 착탄 주변의 주자 피격 경계는 식별 보류입니다.',
  },
  {
    hero: 'flare',
    skill: 1,
    label: '플레어 W · 시전자 중심 폭발',
    center: 'caster',
    offsets: [2.5, 3, 3.5],
    official:
      '운영진 스킬표는 시전자 주변 피해 범위 6m로 표기합니다. 원작 화면의 불꽃 고리 폭이 주자 키의 약 2.9배라 지름으로 읽습니다.',
    original:
      'GIF 2~11번에서 시전자 주위로 퍼지는 바닥 잔광이 보입니다. 옆 주자가 공중에 있고 거리를 확인할 기준점이 부족해 지상 피해 경계는 식별 보류입니다.',
  },
  {
    hero: 'vallet',
    skill: 0,
    label: '발렛 Q · 폭발탄환',
    center: 'impact',
    offsets: [1, 2, 3],
    official:
      '운영진 스킬표는 대상 피해와 사거리 10m를 명시합니다. 광역 피해나 반경 수치는 기재되어 있지 않습니다.',
    original:
      'GIF 17~21번에서 착탄 지점의 폭발이 보입니다. 같은 폭발에 맞은 두 번째 적을 식별하기 어려워 광역 피해 유무와 반경은 증적 부족입니다.',
  },
  {
    hero: 'hammer',
    skill: 0,
    label: '해머 Q · 시전자 중심 분쇄',
    center: 'caster',
    offsets: [2.5, 2.9, 3, 3.1, 3.5],
    official:
      '운영진 스킬표에는 범위 6m로 표기되어 있고, 반경인지 지름인지 명시되어 있지 않습니다.',
    original:
      '원작 2:05에서 Q가 쿨타임으로 바뀐 뒤 마차가 번쩍이고 해머 발밑에서 청백색 충격파가 퍼집니다. 4:42에는 근접한 주자 피격이 보입니다. 두 장면으로 실제 피해 경계를 판독하기 어려워 복각판에는 반경 3m를 잠정 적용했습니다.',
    additionalScene: { video: '-Fh_uNWDOps', start: 125 },
  },
] as const;

export type FxAreaCase = (typeof fxAreaCases)[number];

export const fxBasicEvidence = [
  {
    hero: 'flare',
    id: 'flare-basic',
    clip: 'flare-basic.gif',
    video: null,
    sourceUrl: 'https://m.blog.naver.com/skyj0814123/220151973852',
    start: 69.3,
    label: '황백색 단발 · 표적 보류',
    note: 'Q가 재사용 대기 중일 때 황백색 탄과 잔상이 보입니다. 전방 접촉광의 대상과 최대 사거리는 확인하지 못했습니다.',
  },
  {
    hero: 'longshot',
    id: 'longshot-basic',
    video: 'RcAu-_BsHQM',
    start: 35.53,
    label: '활 · 마차',
    note: '흰 화살 한 발 뒤 차체가 번쩍이고 피해 숫자 43이 뜹니다.',
  },
  {
    hero: 'longshot',
    id: 'longshot-basic-repeat',
    video: 'RcAu-_BsHQM',
    start: 82.11,
    label: '활 · 마차 재접근',
    note: '다른 주자가 없는 장면에서 같은 단발과 차체 점멸을 확인했습니다.',
  },
  {
    hero: 'jade',
    id: 'jade-basic',
    video: 'p8T0apEb8d0',
    start: 32.61,
    label: '번개 단발 · 마차',
    note: '손을 앞으로 뻗고 청백색 탄이 나갑니다. 번개 구는 유지되고 차체가 번쩍입니다.',
  },
  {
    hero: 'jade',
    id: 'jade-basic-repeat',
    video: 'p8T0apEb8d0',
    start: 34.23,
    label: '번개 단발 · 마차 재사격',
    note: '가까워진 위치에서 단발과 마차 피격광이 반복됩니다. 새 스킬 대기는 시작하지 않습니다.',
  },
  {
    hero: 'vallet',
    id: 'vallet-basic',
    video: 'eHL7Gk8tbgA',
    start: 151.77,
    label: '총구 섬광 · 표적 보류',
    note: '단발과 전방 섬광이 보입니다. 스위프트가 마차와 겹쳐 어느 쪽이 맞았는지는 보류합니다.',
  },
  {
    hero: 'abyss',
    id: 'abyss-basic',
    video: '14SXy2o1HjQ',
    start: 49.76,
    label: '보라색 단발 · 피격 보류',
    note: '스킬이 준비된 상태에서 보라색 단발이 나갑니다. 상대 부활 효과가 겹쳐 명중은 보류합니다.',
  },
] as const;

type FrameMark = readonly [frame: number, ms: number, label: string];
type TimingClip = {
  anchor: FrameMark;
  release?: FrameMark;
  outcome: FrameMark;
};

export const fxTimingEvidence: Partial<
  Record<string, { original: TimingClip; revival: TimingClip; note: string }>
> = {
  'longshot-r': {
    original: {
      anchor: [5, 250, '충전 바 표시'],
      release: [24, 1200, '흰색·청색 발사 연출'],
      outcome: [26, 1300, '처치 표시'],
    },
    revival: {
      anchor: [4, 280, '입력 후 첫 촬영 프레임'],
      release: [18, 1260, '투사체 발사'],
      outcome: [19, 1330, '첫 피해'],
    },
    note: '원작은 주변 효과와 겹쳐 첫 시전 자세·HP 차감 시점을 읽기 어렵습니다. 처치 표시는 피격광이나 HP 차감과 다른 단서입니다.',
  },
  'vallet-r': {
    original: {
      anchor: [4, 220, '저격 시전 아이콘'],
      release: [24, 1330, '정면으로 뻗는 탄도'],
      outcome: [24, 1330, '탄도와 같은 프레임의 피해 숫자 후보'],
    },
    revival: {
      anchor: [4, 280, '입력 후 첫 촬영 프레임'],
      release: [18, 1260, '발사 섬광'],
      outcome: [20, 1400, '첫 피해'],
    },
    note: '규칙 95에서 첫 탄환은 입력 30틱 뒤 발사됩니다. 표의 시간은 2틱마다 촬영한 GIF의 재생 시간(프레임당 70ms)입니다. 원작은 여러 공격이 겹쳐 첫 시전 자세와 피해 귀속을 확인하기 어렵습니다.',
  },
};

export const fxWeaponCases = [
  ['망치', 'hammer'],
  ['장검', 'kaiken'],
  ['대검', 'rildin'],
  ['쌍단검', 'kali'],
  ['레이피어', 'swift'],
  ['활', 'longshot'],
  ['총', 'vallet'],
  ['지팡이·번개', 'jade'],
  ['마법탄·화염', 'flare'],
] as const;

export const fxStatusCases = [
  ['침묵 · 어비스 Q', 'abyss', 0],
  ['감속 · 해머 Q', 'hammer', 0],
  ['띄우기 · 테레사 E', 'theresa', 2],
  ['기절 후 감속 · 프로즈 R', 'froze', 3],
  ['동상 · 프로즈 Q', 'froze', 0],
  ['도발 · 매그너스 방패 W', 'magnus', 1, true],
  ['실명 · 프리지아 W', 'freesia', 1],
  ['발화 · 플레어 E', 'flare', 2],
  ['중독 · 칼리 W', 'kali', 1],
  ['보호막 · 제이드 Q', 'jade', 0],
  ['반격 · 릴딘 W', 'rildin', 1],
] as const;

export const conditionLabels: Readonly<Record<string, string>> = {
  stun: '기절',
  stagger: '경직',
  knockUp: '띄우기',
  slow: '감속',
  haste: '가속',
  silence: '침묵',
  confuse: '혼란',
  taunt: '도발',
  blind: '실명',
  frostbite: '동상',
  burn: '발화',
  poison: '중독',
  barrier: '보호막',
  displacement: '강제 이동',
};

export const impactLabels: Record<CombatAttackVisual, string> = {
  physical: '무기 피격',
  magic: '마법 피격',
  fire: '화염 피격',
  ice: '얼음 피격',
  lightning: '번개 피격',
  poison: '독 피격',
  heal: '회복',
  support: '지원',
};
