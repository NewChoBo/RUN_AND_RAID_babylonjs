<script lang="ts">
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import { uiButtonClass } from './elements.ts';

  let {
    variant,
    class: extraClass,
    children,
    ...attributes
  }: HTMLButtonAttributes & { variant?: Parameters<typeof uiButtonClass>[0] } = $props();
</script>

<button type="button" {...attributes} class={[uiButtonClass(variant), extraClass]}>
  {@render children?.()}
</button>
