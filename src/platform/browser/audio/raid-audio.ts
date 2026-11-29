import { heroKit } from '#game/raid/heroes/hero-id.ts';
import { raidSkill } from '#game/raid/heroes/hero-catalog.ts';
import { hofTurretView } from '#game/raid/characters/hof/hof-turret-view.ts';
import { RAID_COUNTERS } from '#game/raid/arena/raid-boss.ts';
import type { RaidAction, RaidView } from '#game/raid/raid-view.ts';
import { RAID_IMPACT_FEEDBACK } from '#content/raid/battle/impact-feedback.ts';
import { audioVolume } from '../device/battle-settings.ts';
import { isRaidScreenHash } from '../navigation/game-navigation.ts';
import { createRaidMusic } from './raid-music.ts';

const effects = [
  'ping',
  'hammer',
  'blade',
  'bow',
  'shot',
  'fire',
  'ice',
  'void',
  'spark',
  'ward',
  'impact',
  'count',
  'signal',
] as const;
type Effect = (typeof effects)[number];
// Release cues for basic, Q, W, E and R. Keep the short impact sample exclusive to confirmed hits.
type ReleaseEffect = Exclude<Effect, 'impact'>;
const sounds: Partial<
  Record<
    ReturnType<typeof heroKit>,
    readonly [ReleaseEffect, ReleaseEffect, ReleaseEffect, ReleaseEffect, ReleaseEffect]
  >
> = {
  hammer: ['hammer', 'hammer', 'hammer', 'blade', 'hammer'],
  longshot: ['bow', 'bow', 'bow', 'bow', 'bow'],
  flare: ['fire', 'fire', 'fire', 'spark', 'fire'],
  alice: ['ward', 'spark', 'ward', 'spark', 'ward'],
  hof: ['shot', 'shot', 'ice', 'spark', 'shot'],
  kali: ['blade', 'blade', 'void', 'void', 'blade'],
  kaiken: ['blade', 'blade', 'spark', 'blade', 'blade'],
  abyss: ['void', 'void', 'spark', 'void', 'void'],
  froze: ['ice', 'ice', 'ice', 'ward', 'ice'],
  magnus: ['hammer', 'hammer', 'spark', 'ward', 'ward'],
  swift: ['blade', 'blade', 'blade', 'spark', 'blade'],
  rildin: ['blade', 'blade', 'hammer', 'blade', 'spark'],
  jade: ['spark', 'ward', 'spark', 'spark', 'spark'],
  theresa: ['hammer', 'ward', 'hammer', 'blade', 'ward'],
  drizz: ['void', 'void', 'hammer', 'hammer', 'hammer'],
  vallet: ['shot', 'shot', 'blade', 'shot', 'shot'],
  freesia: ['spark', 'spark', 'ward', 'ward', 'void'],
};

const contacts = RAID_IMPACT_FEEDBACK.sounds;

export function createRaidAudio() {
  let context: AudioContext | undefined;
  const music = createRaidMusic();
  const buffers = new Map<Effect, AudioBuffer>();
  const loading = new Set<Effect>();
  const active = new Set<AudioBufferSourceNode>();
  let seen = new WeakSet<object>();
  let countdown = -1;
  let lastDischargeTick = -1;
  let lastContactTick = -Infinity;
  let lastContactVolume = 0;
  function electricCue(view: RaidView, slot: number) {
    const counter = view.hazard;
    if (!counter) return;
    const runner = view.runners[slot]!;
    const activeTicks = counter.activeTicks ?? RAID_COUNTERS[counter.kind].active;
    let newest = lastDischargeTick;
    let volume = 0;
    for (const cell of counter.cells) {
      if (cell.phase !== 'impact') continue;
      const released = view.tick + cell.ticks - activeTicks;
      newest = Math.max(newest, released);
      if (released <= lastDischargeTick || view.tick - released > 3) continue;
      const distance = Math.hypot(runner.x - cell.x, runner.z - cell.z);
      volume = Math.max(volume, 0.3 * Math.max(0, 1 - distance / 22));
    }
    // Adjacent pillars discharge together. One spatially attenuated crackle covers the whole row.
    if (volume > 0) play('spark', volume, counter.kind === 'low' ? 1.65 : 1.12);
    lastDischargeTick = newest;
  }
  function unlock(event?: Event) {
    if (!isRaidScreenHash(location.hash) || !window.AudioContext) return;
    try {
      context ??= new AudioContext();
      if (context.state !== 'running') void context.resume().catch(() => {});
      music.unlock(context, event?.isTrusted === true);
    } catch {
      return;
    }
    const ctx = context;
    for (const name of effects) {
      if (buffers.has(name) || loading.has(name)) continue;
      loading.add(name);
      void fetch('./assets/raid/audio/effects/' + name + '.wav')
        .then((res) => {
          if (!res.ok) throw new Error(String(res.status));
          return res.arrayBuffer();
        })
        .then((data) => ctx.decodeAudioData(data))
        .then((buffer) => buffers.set(name, buffer))
        .catch(() => {})
        .finally(() => loading.delete(name));
    }
  }
  function play(name: Effect, volume: number, speed = 1) {
    const buffer = buffers.get(name);
    const percent = audioVolume();
    if (!percent || document.hidden || !buffer || context?.state !== 'running') return;
    // Reserve one voice for confirmed contact during volleys. Team pings always get through.
    if (name !== 'ping' && active.size >= (name === 'impact' ? 10 : 9)) return;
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
  }
  function suspend() {
    stop();
    music.pause();
    if (context?.state === 'running') void context.suspend().catch(() => {});
  }
  function releaseTick(cue: RaidAction) {
    if (cue.releaseTick !== undefined) return cue.releaseTick;
    const attack = cue.skill === 'basic' ? undefined : raidSkill(cue.hero, cue.skill).attack;
    return cue.tick + (attack?.kind === 'projectile' ? (attack.windupTicks ?? 0) : 0);
  }
  return {
    music,
    unlock,
    suspend,
    reset() {
      stop();
      seen = new WeakSet();
      countdown = -1;
      lastDischargeTick = -1;
      lastContactTick = -Infinity;
      lastContactVolume = 0;
    },
    skipPast(view: RaidView) {
      lastDischargeTick = view.tick;
      for (const cue of view.actions) if (releaseTick(cue) <= view.tick) seen.add(cue);
      for (const change of view.healthChanges)
        if ((change.displayTick ?? change.tick) <= view.tick) seen.add(change);
      for (const r of view.runners ?? []) {
        for (const arrow of r.heroView.airArrows ?? []) seen.add(arrow);
        for (const turret of hofTurretView(r.heroView)?.turrets ?? [])
          if (turret.shot) seen.add(turret.shot);
      }
      for (const call of view.calls) if (call) seen.add(call);
    },
    count(seconds: number) {
      if (seconds === countdown) return;
      countdown = seconds;
      play(seconds ? 'count' : 'signal', 0.29);
    },
    update(view: RaidView, slot: number) {
      electricCue(view, slot);
      for (const cue of view.actions) {
        if (seen.has(cue)) continue;
        const age = view.tick - releaseTick(cue);
        if (age < 0) continue;
        seen.add(cue);
        if (age > 9 || cue.cancelledAt !== undefined) continue;
        const basic = cue.skill === 'basic';
        const sound =
          sounds[heroKit(cue.hero)]?.[cue.skill === 'basic' ? 0 : cue.skill + 1] ?? 'blade';
        const volume = (cue.slot === slot ? 0.55 : 0.24) * (basic ? 0.55 : 1);
        play(sound, volume, cue.skill === 3 ? 0.78 : basic ? 1.18 : 1);
      }
      for (const r of view.runners ?? []) {
        function sound(event: { tick: number }, clip: Effect) {
          if (seen.has(event)) return;
          seen.add(event);
          if (view.tick - event.tick <= 3) play(clip, r.slot === slot ? 0.28 : 0.14);
        }
        for (const arrow of r.heroView.airArrows ?? []) sound(arrow, 'bow');
        for (const turret of hofTurretView(r.heroView)?.turrets ?? [])
          if (turret.shot) sound(turret.shot, (['shot', 'ice', 'spark'] as const)[turret.slot]);
      }
      let contact: (typeof contacts)[keyof typeof contacts] | undefined;
      let heal = false;
      for (const change of view.healthChanges) {
        if (seen.has(change)) continue;
        const displayTick = change.displayTick ?? change.tick;
        if (view.tick < displayTick) continue;
        seen.add(change);
        if (
          (change.displayTick !== undefined &&
            change.target !== 'wagon' &&
            view.runners[change.target]!.respawn) ||
          view.tick - displayTick > 9 ||
          (change.target !== slot && change.from !== slot)
        )
          continue;
        if (change.amount > 0) heal = true;
        else if (change.amount < 0) {
          const candidate = contacts[change.impact ?? 'light'];
          if (!contact || candidate.volume > contact.volume) contact = candidate;
        }
      }
      // A cleave has one contact sound across its targets. A heavy strike can interrupt a quiet tick.
      if (
        contact &&
        (view.tick - lastContactTick >= contact.gapTicks || contact.volume > lastContactVolume)
      ) {
        play('impact', contact.volume, contact.pitch);
        lastContactTick = view.tick;
        lastContactVolume = contact.volume;
      }
      if (heal) play('ward', 0.32, 1.24);
      const call = view.calls[view.runners[slot]!.team];
      if (call && !seen.has(call)) {
        seen.add(call);
        play('ping', 0.44);
      }
    },
  };
}
