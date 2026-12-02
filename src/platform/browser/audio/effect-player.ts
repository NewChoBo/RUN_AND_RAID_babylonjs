import { audioVolume } from '../device/battle-settings.ts';

export function createEffectPlayer<Clip extends string>(
  clips: readonly Clip[],
  directory: string,
  recordings?: Readonly<Partial<Record<Clip, string>>>,
) {
  const lifetime = new AbortController();
  const buffers = new Map<Clip, AudioBuffer>();
  const loading = new Set<Clip>();
  const active = new Set<AudioBufferSourceNode>();
  let context: AudioContext | undefined;

  async function load(ctx: AudioContext, clip: Clip) {
    async function decode(path: string) {
      const response = await fetch(directory + path, { signal: lifetime.signal });
      if (!response.ok) throw new Error(`Audio request failed: ${response.status}`);
      return ctx.decodeAudioData(await response.arrayBuffer());
    }
    const recording = recordings?.[clip];
    if (recording) {
      try {
        return await decode('/recordings/' + encodeURIComponent(recording));
      } catch {
        lifetime.signal.throwIfAborted();
      }
    }
    return decode('/effects/' + clip + '.wav');
  }

  function unlock() {
    if (lifetime.signal.aborted || !window.AudioContext) return;
    try {
      context ??= new AudioContext();
      if (context.state !== 'running') void context.resume().catch(() => {});
    } catch {
      return;
    }
    const ctx = context;
    for (const clip of clips) {
      if (buffers.has(clip) || loading.has(clip)) continue;
      loading.add(clip);
      void load(ctx, clip)
        .then((buffer) => {
          if (!lifetime.signal.aborted) buffers.set(clip, buffer);
        })
        .catch(() => {})
        .finally(() => loading.delete(clip));
    }
    return ctx;
  }

  function play(clip: Clip, volume: number, speed = 1, voiceLimit = 9) {
    const buffer = buffers.get(clip);
    const percent = audioVolume();
    if (
      !percent ||
      document.hidden ||
      !buffer ||
      context?.state !== 'running' ||
      active.size >= voiceLimit
    )
      return;
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    gain.gain.value = (volume * percent) / 100;
    source.playbackRate.value = speed;
    source.connect(gain).connect(context.destination);
    active.add(source);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      active.delete(source);
    };
    source.start();
  }

  function stop() {
    for (const source of active) source.stop();
    active.clear();
  }

  return {
    unlock,
    play,
    stop,
    suspend() {
      stop();
      if (context?.state === 'running') void context.suspend().catch(() => {});
    },
    dispose() {
      lifetime.abort();
      stop();
      buffers.clear();
      if (context && context.state !== 'closed') void context.close().catch(() => {});
      context = undefined;
    },
  };
}
