import { defineMessages } from './locale.ts';

export const survivalText = defineMessages(
  {
    field: 'Survival field',
    selectHero: 'Select a hero',
    movement: 'Move',
    keyboard: 'Move · WASD / Arrow keys',
    aim: 'Aim and fire',
    mouse: 'Hold left mouse to aim and fire',
    skillAim: 'Arrow keys to aim · Enter to cast · Esc to cancel',
    auto: 'Auto attack',
    jump: 'Jump',
    damage: 'Target damage {value}',
    loading: 'Loading the field…',
    error: 'Could not load the field.',
    exit: 'Back to lobby',
  },
  {
    field: '생존전 필드',
    selectHero: '영웅 선택',
    movement: '이동',
    keyboard: '이동 · WASD / 방향키',
    aim: '평타 조준·발사',
    mouse: '마우스 왼쪽을 눌러 조준 사격',
    skillAim: '방향키로 조준 · Enter 시전 · Esc 취소',
    auto: '자동 평타',
    jump: '점프',
    damage: '표적 피해 {value}',
    loading: '필드를 불러오는 중…',
    error: '필드를 불러오지 못했습니다.',
    exit: '로비로',
  },
);
