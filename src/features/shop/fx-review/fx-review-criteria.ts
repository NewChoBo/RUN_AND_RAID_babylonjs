import type { RaidAttackVisual } from '#content/raid/balance/attack-effects.ts';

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
  ['범위·피해', '경계 안·밖과 대상별 피해를 확인하고 방어 전 피해, 흡수량, HP 감소를 기록합니다.'],
  ['반복·가독성', '연타와 지속 피해의 간격, 여러 효과가 겹치거나 취소될 때의 표시를 확인합니다.'],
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
      anchor: [5, 420, '시전 자세 변화 후보'],
      release: [16, 1330, '흰색 투사체'],
      outcome: [18, 1500, '대상 피격광'],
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
      anchor: [6, 400, '시전 자세 변화 후보'],
      outcome: [7, 470, '대상 피격광'],
    },
    note: '원작은 여러 공격이 겹쳐 첫 시전 자세와 피해 귀속을 확인할 증적이 필요합니다. 리바이벌 GIF에서는 피격광에 앞선 탄도 프레임을 식별하기 어렵습니다.',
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
  ['침묵 · 어비스 Q', 'abyss'],
  ['감속 · 해머 Q', 'hammer'],
  ['띄우기 · 테레사 E', 'theresa'],
  ['기절 후 감속 · 프로즈 R', 'froze'],
  ['동상 · 프로즈 Q', 'froze'],
  ['도발 · 매그너스 방패 W', 'magnus', true],
  ['실명 · 프리지아 W', 'freesia'],
  ['발화 · 플레어 E', 'flare'],
  ['중독 · 칼리 W', 'kali'],
  ['보호막 · 제이드 Q', 'jade'],
  ['반격 · 릴딘 W', 'rildin'],
] as const;

export const conditionLabels: Readonly<Record<string, string>> = {
  stun: '기절',
  stagger: '경직',
  knockUp: '띄우기',
  slow: '감속',
  haste: '가속',
  silence: '침묵',
  taunt: '도발',
  blind: '실명',
  frostbite: '동상',
  burn: '발화',
  poison: '중독',
  barrier: '보호막',
  displacement: '강제 이동',
};

export const impactLabels: Record<RaidAttackVisual, string> = {
  physical: '무기 피격',
  magic: '마법 피격',
  fire: '화염 피격',
  ice: '얼음 피격',
  lightning: '번개 피격',
  poison: '독 피격',
  heal: '회복',
  support: '지원',
};
