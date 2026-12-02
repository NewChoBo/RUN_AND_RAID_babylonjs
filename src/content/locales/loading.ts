import { defineMessages } from './locale.ts';
import { english } from './en/loading.ts';
import { korean } from './ko/loading.ts';

export const loadingText = defineMessages('loading', english, korean);
