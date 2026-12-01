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

export function uiButton(
  text: string,
  options: {
    action?: () => void;
    variant?: 'plain' | 'raised' | 'compact';
    disabled?: boolean;
  } = {},
) {
  const node = createButton(text, options.action);
  node.className = 'ui-button';
  if (options.variant) node.classList.add(`ui-button--${options.variant}`);
  node.disabled = options.disabled ?? false;
  return node;
}

export function menuButton(
  parent: HTMLElement,
  text: string,
  { action, variant = 'standard' }: { action?: () => void; variant?: 'standard' | 'practice' } = {},
) {
  const node = uiButton(text, { action, disabled: !action });
  node.classList.add('ui-button--menu');
  if (variant === 'practice') node.classList.add('ui-button--menu-practice');
  parent.append(node);
  return node;
}
