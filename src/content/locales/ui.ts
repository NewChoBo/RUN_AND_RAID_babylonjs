import { defineMessages } from './locale.ts';
import { english } from './en/ui.ts';
import { korean } from './ko/ui.ts';

export type UiMessage = keyof typeof english;
export const uiText = defineMessages('ui', english, korean satisfies Record<UiMessage, string>);
