import type { CombatSoundId } from '#content/combat/sound-assets.ts';
import type { CombatMatch } from '#game/combat/combat-match.ts';

type CombatAudioView = Pick<CombatMatch, 'tick' | 'actions' | 'runners' | 'healthChanges'>;
type Play = (clip: CombatSoundId, volume: number, speed?: number, voiceLimit?: number) => void;

const contactSounds = {
  repeated: { volume: 0.17, pitch: 1.32, gapSeconds: 0.6 },
  light: { volume: 0.36, pitch: 1.15, gapSeconds: 4 / 30 },
  heavy: { volume: 0.58, pitch: 0.83, gapSeconds: 5 / 30 },
} as const;

export function createCombatAudio(play: Play, tickRate: number) {
  let seen = new WeakSet<object>();
  let lastContactTick = -Infinity;
  let lastContactVolume = 0;
  return {
    reset() {
      seen = new WeakSet();
      lastContactTick = -Infinity;
      lastContactVolume = 0;
    },
    skipPast(view: CombatAudioView) {
      for (const cue of view.actions) if (cue.sound.tick <= view.tick) seen.add(cue);
      for (const change of view.healthChanges)
        if ((change.displayTick ?? change.tick) <= view.tick) seen.add(change);
      for (const runner of view.runners)
        for (const cue of runner.heroView.soundCues ?? []) if (cue.tick <= view.tick) seen.add(cue);
    },
    update(view: CombatAudioView, slot: number) {
      const { tick } = view;
      for (const cue of view.actions) {
        if (seen.has(cue) || cue.sound.tick > tick) continue;
        seen.add(cue);
        if ((tick - cue.sound.tick) / tickRate > 0.3 || cue.cancelledAt !== undefined) continue;
        const basic = cue.skill === 'basic';
        const volume = (cue.slot === slot ? 0.55 : 0.24) * (basic ? 0.55 : 1);
        play(cue.sound.clip, volume, cue.skill === 3 ? 0.78 : basic ? 1.18 : 1);
      }
      for (const runner of view.runners) {
        for (const cue of runner.heroView.soundCues ?? []) {
          if (seen.has(cue) || cue.tick > tick) continue;
          seen.add(cue);
          if ((tick - cue.tick) / tickRate <= 0.1)
            play(cue.clip, runner.slot === slot ? 0.28 : 0.14);
        }
      }
      let contact: (typeof contactSounds)[keyof typeof contactSounds] | undefined;
      let heal = false;
      for (const change of view.healthChanges) {
        const displayTick = change.displayTick ?? change.tick;
        if (seen.has(change) || displayTick > tick) continue;
        seen.add(change);
        if (
          (change.displayTick !== undefined &&
            typeof change.target === 'number' &&
            view.runners[change.target]?.respawn) ||
          (tick - displayTick) / tickRate > 0.3 ||
          (change.target !== slot && change.from !== slot)
        )
          continue;
        if (change.amount > 0) heal = true;
        else if (change.amount < 0) {
          const candidate = contactSounds[change.impact ?? 'light'];
          if (!contact || candidate.volume > contact.volume) contact = candidate;
        }
      }
      // One contact sound per update, with one extra voice available over ordinary releases.
      if (
        contact &&
        ((tick - lastContactTick) / tickRate >= contact.gapSeconds ||
          contact.volume > lastContactVolume)
      ) {
        play('impact', contact.volume, contact.pitch, 10);
        lastContactTick = tick;
        lastContactVolume = contact.volume;
      }
      if (heal) play('ward', 0.32, 1.24);
    },
  };
}
