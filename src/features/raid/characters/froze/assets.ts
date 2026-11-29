export const frozeAssets = {
  appearance: { cape: '#69d8fb', sprite: 'twirl_01', particles: 'spiral' },
  skillIcons: [
    './assets/raid/characters/froze/skill-icons/froze0.png',
    './assets/raid/characters/froze/skill-icons/froze1.png',
    './assets/raid/characters/froze/skill-icons/froze2.png',
    './assets/raid/characters/froze/skill-icons/froze3.png',
    './assets/raid/characters/froze/skill-icons/froze4.png',
  ],
  draft: {
    faceSource:
      'https://cafeptthumb-phinf.pstatic.net/20140421_22/chivalrykgt_1398066568233UW6Jh_JPEG/%C7%C1%B7%CE%C1%EE.jpg',
    article: 3322,
    skins: [
      { art: '프로즈 기본', en: 'Default', effect: 'hp', modelSkin: 'default' },
      { art: '캣 우먼 프로즈', en: 'Catwoman', effect: 'speed', modelSkin: 'roadcat' },
      { art: '도시 여자 프로즈', en: 'City Girl', effect: 'power', modelSkin: 'citygirl' },
    ],
  },
} as const;
