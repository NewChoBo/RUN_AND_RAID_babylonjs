<script lang="ts">
  import { tick } from 'svelte';
  import UiButton from './UiButton.svelte';
  import './styles/pager.css';

  let {
    page,
    count,
    labels,
    onchange,
    class: extraClass,
  }: {
    /** Zero-based page shown now. */
    page: number;
    count: number;
    labels: {
      group: string;
      previous: string;
      next: string;
      status(page: number, count: number): string;
    };
    onchange(page: number): void;
    class?: string;
  } = $props();
  let group = $state<HTMLElement>();

  async function turn(step: -1 | 1) {
    const next = page + step;
    if (next < 0 || next >= count) return;
    onchange(next);
    await tick();
    // The button that reached the end is now disabled and has lost focus; keep it on the pager.
    const [previous, following] = group?.querySelectorAll('button') ?? [];
    const pressed = step < 0 ? previous : following;
    if (pressed?.disabled) (step < 0 ? following : previous)?.focus({ preventScroll: true });
  }
</script>

{#if count > 1}
  <div class={['ui-pager', extraClass]} role="group" aria-label={labels.group} bind:this={group}>
    <UiButton disabled={page <= 0} onclick={() => turn(-1)}>
      {labels.previous}
    </UiButton>
    <output aria-live="polite">{labels.status(page + 1, count)}</output>
    <UiButton disabled={page >= count - 1} onclick={() => turn(1)}>
      {labels.next}
    </UiButton>
  </div>
{/if}
