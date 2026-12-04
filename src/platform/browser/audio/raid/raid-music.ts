import { observeMusicVolume } from '../../device/battle-settings.ts';

const tracks = {
  draft: './assets/raid/audio/music/wasteland-showdown.mp3',
  battle: './assets/raid/audio/music/heroic-demise.mp3',
} as const;
type Track = keyof typeof tracks;

/** Stream one score at a time, with a Web Audio gain for mobile volume control. */
export function createRaidMusic() {
  const player = new Audio();
  player.preload = 'none';
  let gain: GainNode | undefined;
  let track: Track | null = null;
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
    if (player.getAttribute('src') !== tracks[track]) {
      player.pause();
      player.loop = true;
      player.src = tracks[track];
    }
    if (player.paused) void player.play().catch(() => {});
  }
  observeMusicVolume((percent) => {
    volume = percent;
    sync();
  });
  document.addEventListener('visibilitychange', sync);

  return {
    unlock(context: AudioContext, gesture: boolean) {
      if (!gain) {
        gain = context.createGain();
        gain.gain.value = 0;
        context.createMediaElementSource(player).connect(gain).connect(context.destination);
      }
      if (track) sync();
      else if (gesture && !primed && volume > 0 && !document.hidden) {
        // The room may open asynchronously. Activate this same element on the menu tap
        // with a short, silent (zero gain) cue before switching it to the first song.
        primed = true;
        player.loop = false;
        player.src = './assets/raid/audio/effects/count.wav';
        void player.play().catch(() => {
          primed = false;
        });
      }
    },
    play(next: Track) {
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
