import { defineMessages } from './locale.ts';

export const survivalText = defineMessages(
  {
    field: 'Survival field',
    selectHero: 'Select a hero',
    movement: 'Move',
    keyboard: 'Move · WASD / Arrow keys · Jump · Space',
    skillAim: 'Arrow keys to aim · Enter to cast · Esc to cancel',
    auto: 'Auto attack',
    jump: 'Jump',
    health: 'HP {current}/{max}',
    kills: 'Kills {value}',
    reviving: 'Respawn in {seconds}s',
    loading: 'Loading the field…',
    error: 'Could not load the field.',
    exit: 'Back to lobby',
  },
  {
    field: '생존전 필드',
    selectHero: '영웅 선택',
    movement: '이동',
    keyboard: '이동 · WASD / 방향키 · 점프 · Space',
    skillAim: '방향키로 조준 · Enter 시전 · Esc 취소',
    auto: '자동 평타',
    jump: '점프',
    health: '체력 {current}/{max}',
    kills: '처치 {value}',
    reviving: '{seconds}초 후 부활',
    loading: '필드를 불러오는 중…',
    error: '필드를 불러오지 못했습니다.',
    exit: '로비로',
  },
);
