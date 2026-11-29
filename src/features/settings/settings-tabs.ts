import { uiText } from '../../content/locales/ui.ts';
import { button, element } from '../../ui/elements.ts';

const tabs = ['controls', 'graphics', 'audio'] as const;

export function createSettingsTabs(parent: HTMLElement, prefix: string) {
  const rail = document.createElement('div');
  rail.className = 'settings-tabs';
  rail.setAttribute('role', 'tablist');
  rail.setAttribute('aria-label', uiText('settings'));
  parent.before(rail);
  const views = tabs.map((tab, index) => {
    const control = button(rail, uiText(tab), () => select(index));
    const content = element('section', parent);
    control.id = `${prefix}-${tab}-tab`;
    content.id = `${prefix}-${tab}-panel`;
    content.className = 'battle-settings';
    control.setAttribute('role', 'tab');
    control.setAttribute('aria-controls', content.id);
    content.setAttribute('role', 'tabpanel');
    content.setAttribute('aria-labelledby', control.id);
    return { control, content };
  });
  function select(index: number, focus = false) {
    for (const [position, { control, content }] of views.entries()) {
      const selected = position === index;
      control.tabIndex = selected ? 0 : -1;
      control.setAttribute('aria-selected', String(selected));
      content.hidden = !selected;
      if (selected && focus) control.focus();
    }
  }
  rail.addEventListener('keydown', (event) => {
    const index = views.findIndex(({ control }) => control === event.target);
    if (index < 0) return;
    const count = views.length;
    const keys: Record<string, number> = {
      ArrowLeft: (index + count - 1) % count,
      ArrowRight: (index + 1) % count,
      Home: 0,
      End: count - 1,
    };
    const next = keys[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(next, true);
  });
  select(0);
  return { graphics: views[1]!.content, audio: views[2]!.content, controls: views[0]!.content };
}
