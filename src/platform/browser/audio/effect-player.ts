import {
  combatSoundDirectory,
  combatSoundIds,
  type CombatSoundId,
} from '#content/combat/sound-assets.ts';
import { combatSoundRecordings } from '#content/combat/sound-recordings.ts';
import { soundTakes, type SoundTake } from '#content/combat/sound-takes.ts';
import { createVariantPicker } from '#presentation/combat/audio/sound-variants.ts';
import { audioVolume } from '../device/battle-settings.ts';
import type { TakePlayer } from './combat-audio.ts';

/** Generated effects and voices playing at once; past these a new one is dropped. */
const takeLimit = { effect: 12, voice: 3 } as const;

/** A touch release can activate browser audio even when the match itself starts later. */
export function bindAudioUnlock(unlock: (event: Event) => void, signal?: AbortSignal) {
  document.addEventListener('pointerup', unlock, { capture: true, signal });
  document.addEventListener('keydown', unlock, { capture: true, signal });
}

export function createCombatEffectPlayer<Extra extends string = never>(
  extras: readonly Extra[] = [],
) {
  type Clip = CombatSoundId | Extra;
  const clips: readonly Clip[] = [...combatSoundIds, ...extras];
  const recordings: Readonly<Partial<Record<string, string>>> = combatSoundRecordings;
  const lifetime = new AbortController();
  const buffers = new Map<Clip, AudioBuffer>();
  const loading = new Set<Clip>();
  const active = new Set<AudioBufferSourceNode>();
  const takeBuffers = new Map<string, AudioBuffer>();
  /** Take files being decoded, until they are decoded or fail. */
  const takeLoading = new Map<string, Promise<void>>();
  /** Every take file wanted, fetched as soon as it is wanted: no audio context is needed. */
  const takeFiles = new Map<string, Promise<ArrayBuffer | undefined>>();
  const activeTakes = {
    effect: new Set<AudioBufferSourceNode>(),
    voice: new Set<AudioBufferSourceNode>(),
  };
  const voices = new Map<number, AudioBufferSourceNode>();
  const pickTake = createVariantPicker(Math.random);
  let context: AudioContext | undefined;
  /** Everything passes a soft limiter, so stacked hits and voices do not clip. */
  let output: AudioNode | undefined;

  async function load(ctx: AudioContext, clip: Clip) {
    async function decode(path: string) {
      const response = await fetch(combatSoundDirectory + path, { signal: lifetime.signal });
      if (!response.ok) throw new Error(`Audio request failed: ${response.status}`);
      return ctx.decodeAudioData(await response.arrayBuffer());
    }
    const recording = recordings[clip];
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
    if (!output) {
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.knee.value = 6;
      limiter.ratio.value = 8;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.12;
      limiter.connect(ctx.destination);
      output = limiter;
    }
    void loadTakes(ctx);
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
    source.connect(gain).connect(output ?? context.destination);
    active.add(source);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      active.delete(source);
    };
    source.start();
  }

  function fetchTake(file: string) {
    let data = takeFiles.get(file);
    if (!data) {
      data = fetch(`./assets/heroes/${file}`, { signal: lifetime.signal })
        .then((response) => {
          if (!response.ok) throw new Error(`Audio request failed: ${response.status}`);
          return response.arrayBuffer();
        })
        .catch(() => {
          // A failed request is forgotten, so a later match asks for the file again.
          if (takeFiles.get(file) === data) takeFiles.delete(file);
          return undefined;
        });
      takeFiles.set(file, data);
    }
    return data;
  }

  /** Decode the fetched takes once the browser allows audio. Each file decodes once. */
  function loadTakes(ctx: AudioContext) {
    return Promise.all(
      [...takeFiles].map(([file, data]) => {
        if (takeBuffers.has(file)) return Promise.resolve();
        let decoding = takeLoading.get(file);
        if (!decoding) {
          decoding = data
            .then((bytes) => bytes && ctx.decodeAudioData(bytes))
            .then((buffer) => {
              if (buffer && !lifetime.signal.aborted) takeBuffers.set(file, buffer);
            })
            .catch(() => {})
            .finally(() => takeLoading.delete(file));
          takeLoading.set(file, decoding);
        }
        return decoding;
      }),
    );
  }

  const takes: TakePlayer = {
    async prepare(sounds) {
      const files = sounds.flatMap((sound) => (soundTakes[sound] ?? []).map(({ file }) => file));
      const fetched = await Promise.all(files.map(fetchTake));
      if (context) await loadTakes(context);
      return fetched.every((bytes) => bytes !== undefined);
    },
    play(request) {
      const percent = audioVolume();
      const all = soundTakes[request.sound] ?? [];
      const ready = all.filter((take) => takeBuffers.has(take.file));
      if (!percent || document.hidden || context?.state !== 'running' || !output) return false;
      const take: SoundTake | undefined = pickTake(request.sound, ready);
      if (!take) return false;
      const bus = request.voice ? 'voice' : 'effect';
      if (request.voice) {
        const playing = voices.get(request.voice.owner);
        if (playing && !request.voice.interrupt) return true;
        playing?.stop();
      }
      if (activeTakes[bus].size >= takeLimit[bus]) return true;
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = takeBuffers.get(take.file)!;
      gain.gain.value = (request.volume * take.gain * percent) / 100;
      source.playbackRate.value = request.speed ?? 1;
      source.connect(gain).connect(output);
      activeTakes[bus].add(source);
      const owner = request.voice?.owner;
      if (owner !== undefined) voices.set(owner, source);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
        activeTakes[bus].delete(source);
        if (owner !== undefined && voices.get(owner) === source) voices.delete(owner);
      };
      source.start(context.currentTime + (request.delay ?? 0), take.offset, take.duration);
      return true;
    },
  };

  function stop() {
    for (const source of active) source.stop();
    active.clear();
    for (const bus of Object.values(activeTakes)) {
      for (const source of bus) source.stop();
      bus.clear();
    }
    voices.clear();
  }

  return {
    unlock,
    play,
    takes,
    stop,
    suspend() {
      stop();
      if (context?.state === 'running') void context.suspend().catch(() => {});
    },
    dispose() {
      lifetime.abort();
      stop();
      buffers.clear();
      takeBuffers.clear();
      output = undefined;
      if (context && context.state !== 'closed') void context.close().catch(() => {});
      context = undefined;
    },
  };
}
