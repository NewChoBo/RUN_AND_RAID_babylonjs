import { observeMusicVolume } from '../device/battle-settings.ts';

// A silent PCM cue primes the element for route changes after the first mobile gesture.
const silence =
  'data:audio/wav;base64,UklGRiwAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQgAAACAgICAgICAgA==';

/** Stream one score at a time, with a Web Audio gain for mobile volume control. */
export function createMusicPlayer() {
  const player = new Audio();
  player.preload = 'none';
  let context: AudioContext | undefined;
  let gain: GainNode | undefined;
  let track: string | null = null;
  let paused = false;
  let primed = false;
  let volume = 0;

  function sync() {
    if (!gain) return;
    const audible = track !== null && !paused && !document.hidden && volume > 0;
    gain.gain.value = audible ? volume / 100 : 0;
    if (!track || !audible) {
      player.pause();
      return;
    }
    if (player.getAttribute('src') !== track) {
      player.pause();
      player.loop = true;
      player.src = track;
    }
    if (player.paused) void player.play().catch(() => {});
  }
  observeMusicVolume((percent) => {
    volume = percent;
    sync();
  });
  document.addEventListener('visibilitychange', sync);

  return {
    get current() {
      return track;
    },
    unlock(event: Event) {
      if (!event.isTrusted || document.hidden || !window.AudioContext) return;
      try {
        context ??= new AudioContext();
        if (context.state !== 'running') void context.resume().catch(() => {});
      } catch {
        return;
      }
      if (!gain) {
        gain = context.createGain();
        gain.gain.value = 0;
        context.createMediaElementSource(player).connect(gain).connect(context.destination);
      }
      if (track) sync();
      else if (!primed && volume > 0) {
        primed = true;
        player.loop = false;
        player.src = silence;
        void player.play().catch(() => {
          primed = false;
        });
      }
    },
    play(next: string) {
      if (track === next && !paused) return;
      track = next;
      paused = false;
      sync();
    },
    pause() {
      paused = true;
      sync();
    },
    stop() {
      if (!track) return;
      track = null;
      sync();
      player.removeAttribute('src');
      player.load();
    },
  };
}

export type MusicPlayer = ReturnType<typeof createMusicPlayer>;
