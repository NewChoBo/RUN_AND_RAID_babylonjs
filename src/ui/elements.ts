export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  parent: HTMLElement,
  text = '',
) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  parent.append(node);
  return node;
}

function createButton(text: string, action?: () => void) {
  const node = document.createElement('button');
  node.type = 'button';
  node.textContent = text;
  if (action) node.onclick = action;
  return node;
}

export function button(parent: HTMLElement, text: string, action?: () => void) {
  const node = createButton(text, action);
  parent.append(node);
  return node;
}

type ButtonVariant = 'plain' | 'raised' | 'compact' | 'menu' | 'menu-practice';

export function uiButtonClass(variant?: ButtonVariant) {
  if (variant === 'menu-practice') return 'ui-button ui-button--menu ui-button--menu-practice';
  return variant ? `ui-button ui-button--${variant}` : 'ui-button';
}

export function uiButton(
  text: string,
  options: {
    action?: () => void;
    variant?: ButtonVariant;
    disabled?: boolean;
  } = {},
) {
  const node = createButton(text, options.action);
  node.className = uiButtonClass(options.variant);
  node.disabled = options.disabled ?? false;
  return node;
}

export function menuButton(
  parent: HTMLElement,
  text: string,
  { action, variant = 'standard' }: { action?: () => void; variant?: 'standard' | 'practice' } = {},
) {
  const node = uiButton(text, {
    action,
    disabled: !action,
    variant: variant === 'practice' ? 'menu-practice' : 'menu',
  });
  parent.append(node);
  return node;
}
