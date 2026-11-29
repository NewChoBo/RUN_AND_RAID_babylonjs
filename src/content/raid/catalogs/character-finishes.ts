// These UV masks belong to the named material of each exported outfit.
export const CHARACTER_FINISH_MASKS: Readonly<Partial<Record<string, string>>> = {
  'hammer/default': 'Material #57.002',
  'froze/default': 'Material #872.016',
  'longshot/default': 'Material #118.003',
  'rildin/default': 'Material #22.045',
  'magnus/default': 'Material #284.012',
  'kaiken/default': 'Material #235.002',
  'hof/default': 'Material #813.020',
  'abyss/default': 'Material #56',
};

export const CHARACTER_HIGHLIGHT = { intensity: 1.3, fallbackRoughness: 0.74 } as const;
