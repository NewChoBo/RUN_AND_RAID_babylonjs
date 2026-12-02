<script lang="ts" generics="Key extends string">
  import type { Snippet } from 'svelte';
  import { tabIndexForKey } from './tabs.ts';
  import './styles/tabs.css';

  let {
    label,
    prefix,
    tabs,
    panel,
    beforePanels,
    afterPanels,
    bodyClass,
    panelClass,
  }: {
    label: string;
    prefix: string;
    tabs: readonly { id: Key; label: string }[];
    panel: Snippet<[Key]>;
    beforePanels?: Snippet;
    afterPanels?: Snippet;
    bodyClass?: string;
    panelClass?: string;
  } = $props();
  let activeIndex = $state(0);

  function moveFocus(event: KeyboardEvent & { currentTarget: HTMLButtonElement }, index: number) {
    const next = tabIndexForKey(event.key, index, tabs.length);
    if (next < 0) return;
    event.preventDefault();
    activeIndex = next;
    event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
  }
</script>

<div class="ui-tabs" role="tablist" aria-label={label}>
  {#each tabs as tab, index (tab.id)}
    <button
      type="button"
      id={`${prefix}-${tab.id}-tab`}
      role="tab"
      aria-controls={`${prefix}-${tab.id}-panel`}
      aria-selected={activeIndex === index}
      tabindex={activeIndex === index ? 0 : -1}
      onclick={() => (activeIndex = index)}
      onkeydown={(event) => moveFocus(event, index)}
    >
      {tab.label}
    </button>
  {/each}
</div>

<div class={bodyClass}>
  {@render beforePanels?.()}
  {#each tabs as tab, index (tab.id)}
    <div
      id={`${prefix}-${tab.id}-panel`}
      class={panelClass}
      role="tabpanel"
      aria-labelledby={`${prefix}-${tab.id}-tab`}
      hidden={activeIndex !== index}
    >
      {@render panel(tab.id)}
    </div>
  {/each}
  {@render afterPanels?.()}
</div>
