import { defineMessages } from './locale.ts';
import { english } from './en/startup.ts';
import { korean } from './ko/startup.ts';

export const startupText = defineMessages('startup', english, korean);
