import { element, uiButton } from '../../ui/elements.ts';

export function shopSkillButton(
  { key, name, icon }: { key: string; name: string; icon?: string },
  select: () => void,
) {
  const button = uiButton('', { action: select });
  button.setAttribute('aria-label', name);
  if (icon) {
    const image = element('img', button);
    image.alt = '';
    image.src = icon;
  }
  element('span', button, key);
  return button;
}
