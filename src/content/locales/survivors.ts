import { defineMessages } from './locale.ts';
import { english } from './en/survivors.ts';
import { korean } from './ko/survivors.ts';

export const survivalText = defineMessages('survivors', english, korean);
