export function mountTabs(
  rail: HTMLElement,
  views: readonly { control: HTMLButtonElement; panel: HTMLElement }[],
  onSelect?: (control: HTMLButtonElement) => void,
) {
  const panels = new Set(views.map(({ panel }) => panel));
  rail.classList.add('ui-tabs');
  rail.setAttribute('role', 'tablist');
  for (const { control, panel } of views) {
    control.setAttribute('role', 'tab');
    control.setAttribute('aria-controls', panel.id);
    panel.setAttribute('role', 'tabpanel');
    control.addEventListener('click', () => select(control));
  }

  function select(control: HTMLButtonElement, moveFocus = false) {
    const active = views.find((view) => view.control === control);
    if (!active) return;
    for (const view of views) {
      const selected = view === active;
      view.control.tabIndex = selected ? 0 : -1;
      view.control.setAttribute('aria-selected', String(selected));
    }
    for (const panel of panels) panel.hidden = panel !== active.panel;
    active.panel.setAttribute('aria-labelledby', control.id);
    onSelect?.(control);
    if (moveFocus) control.focus();
  }

  rail.addEventListener('keydown', (event) => {
    const at = views.findIndex(({ control }) => control === event.target);
    if (at < 0) return;
    const count = views.length;
    const shortcuts: Record<string, number> = {
      ArrowLeft: (at + count - 1) % count,
      ArrowRight: (at + 1) % count,
      Home: 0,
      End: count - 1,
    };
    const next = views[shortcuts[event.key] ?? -1];
    if (!next) return;
    event.preventDefault();
    select(next.control, true);
  });

  if (views[0]) select(views[0].control);
  return select;
}
