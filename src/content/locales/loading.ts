import { defineMessages } from './locale.ts';
import { korean } from './ko/loading.ts';

export const loadingText = defineMessages(
  {
    modelLoading: 'Loading…',
    modelReady: 'Ready',
    modelFallback: 'Basic model',
    lineupProgress: 'Models on this device {count}/{total}',
    tip: 'Play tip',
    tipAdvance: 'Drag up from the exclamation mark to tell your teammate to advance.',
  },
  korean,
);
