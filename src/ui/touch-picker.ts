import { translate } from '#content/locales/locale.ts';
import { dialogHeader } from './dialog.ts';
import { uiButton } from './elements.ts';
export type TouchChoice = {
  value: string;
  label: string;
  image?: string;
  srcset?: string;
  group?: string;
};

export function choiceCard(choice: TouchChoice, active: boolean, choose: () => void) {
  const card = uiButton('', { action: choose });
  card.classList.add('choice-card');
  card.setAttribute('aria-pressed', String(active));
  if (choice.image) {
    const image = document.createElement('img');
    image.alt = '';
    image.loading = 'lazy';
    if (choice.srcset) {
      image.sizes = 'auto, 30vw';
      image.srcset = choice.srcset;
    }
    image.src = choice.image;
    card.append(image);
  }
  card.append(choice.label);
  return card;
}

export function touchPicker(
  trigger: HTMLButtonElement,
  title: string,
  onPick: (value: string) => void,
  { showSelection = true } = {},
) {
  const dialog = document.createElement('dialog');
  dialog.className = 'ui-dialog touch-picker';
  dialogHeader(dialog, title);
  const body = document.createElement('div');
  body.className = 'ui-dialog-body';
  const groups = document.createElement('nav');
  groups.setAttribute('aria-label', translate('ui', 'character'));
  const cards = document.createElement('div');
  cards.className = 'choice-grid';
  body.append(groups, cards);
  dialog.append(body);
  document.body.append(dialog);
  trigger.setAttribute('aria-haspopup', 'dialog');
  const portrait = matchMedia('(orientation: portrait)');
  portrait.addEventListener('change', () => {
    if (portrait.matches && dialog.open) dialog.close();
  });
  let choices: TouchChoice[] = [];
  let value = '';
  function setValue(next: string) {
    value = next;
    trigger.textContent = showSelection
      ? title + ' · ' + (choices.find((c) => c.value === next)?.label ?? '')
      : title;
  }
  function display(group?: string) {
    for (const b of groups.querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(b.textContent === group));
    cards.replaceChildren(
      ...choices
        .filter((c) => c.group === group)
        .map((c) =>
          choiceCard(c, c.value === value, () => {
            setValue(c.value);
            dialog.close();
            onPick(value);
          }),
        ),
    );
    cards.scrollTop = 0;
  }
  trigger.onclick = () => {
    const group = choices.find((c) => c.value === value)?.group;
    const names = [
      ...new Set(choices.map((c) => c.group).filter((g): g is string => g !== undefined)),
    ];
    groups.hidden = !names.length;
    groups.replaceChildren(
      ...names.map((g) => choiceCard({ label: g, value: g }, g === group, () => display(g))),
    );
    display(group);
    dialog.showModal();
    (
      groups.querySelector('[aria-pressed=true]') ?? cards.querySelector('[aria-pressed=true]')
    )?.scrollIntoView({ block: 'nearest' });
  };
  return {
    setValue,
    set(options: TouchChoice[], current: string) {
      choices = options;
      setValue(current);
    },
    close() {
      if (dialog.open) dialog.close();
    },
  };
}
