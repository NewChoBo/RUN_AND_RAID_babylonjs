<script lang="ts">
  import UiIcon from '../../ui/UiIcon.svelte';

  let {
    id,
    label,
    volume,
    setEnabled,
    setVolume,
  }: {
    id: string;
    label: string;
    volume: number;
    setEnabled: (enabled: boolean) => void;
    setVolume: (volume: number) => void;
  } = $props();
</script>

<div class="battle-volume">
  <label for={`${id}-volume`}>{label}</label>
  <span aria-hidden="true">{volume}%</span>
  <div>
    <label class="battle-speaker">
      <input
        type="checkbox"
        {id}
        aria-label={label}
        checked={volume > 0}
        onchange={(event) => setEnabled(event.currentTarget.checked)}
      />
      <UiIcon name="sound" />
      <UiIcon name="muted" />
    </label>
    <input
      type="range"
      id={`${id}-volume`}
      min="0"
      max="100"
      step="1"
      value={volume}
      aria-valuetext={`${volume}%`}
      oninput={(event) => setVolume(event.currentTarget.valueAsNumber)}
    />
  </div>
</div>
