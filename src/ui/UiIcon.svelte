<script lang="ts">
  import { uiIconHref, type UiIconName } from './icons.ts';
  let { name }: { name: UiIconName } = $props();
</script>

<svg class="ui-icon" aria-hidden="true" focusable="false"><use href={uiIconHref(name)} /></svg>
