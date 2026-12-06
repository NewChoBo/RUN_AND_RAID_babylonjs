import type { MusicPlayer } from '../music-player.ts';

const tracks = {
  draft: './assets/raid/audio/music/wasteland-showdown.mp3',
  battle: './assets/raid/audio/music/heroic-demise.mp3',
};

export function createRaidMusic(player: MusicPlayer) {
  const ownsTrack = () => player.current === tracks.draft || player.current === tracks.battle;
  return {
    play(track: keyof typeof tracks) {
      player.play(tracks[track]);
    },
    pause() {
      if (ownsTrack()) player.pause();
    },
    stop() {
      if (ownsTrack()) player.stop();
    },
  };
}
