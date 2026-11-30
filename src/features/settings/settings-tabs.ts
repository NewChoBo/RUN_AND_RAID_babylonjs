import { uiText } from '#content/locales/ui.ts';
import { button, element } from '../../ui/elements.ts';
import { mountTabs } from '../../ui/tabs.ts';

const tabs = ['controls', 'graphics', 'audio'] as const;

export function createSettingsTabs(parent: HTMLElement, prefix: string) {
  const rail = document.createElement('div');
  rail.setAttribute('aria-label', uiText('settings'));
  parent.before(rail);
  const views = tabs.map((tab) => {
    const control = button(rail, uiText(tab));
    const panel = element('section', parent);
    control.id = `${prefix}-${tab}-tab`;
    panel.id = `${prefix}-${tab}-panel`;
    panel.className = 'battle-settings';
    return { control, panel };
  });
  mountTabs(rail, views);
  return { graphics: views[1]!.panel, audio: views[2]!.panel, controls: views[0]!.panel };
}
