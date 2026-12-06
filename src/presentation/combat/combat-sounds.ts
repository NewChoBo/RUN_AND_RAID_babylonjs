import {
  heroSounds,
  soundAdopted,
  soundStages,
  stageIds,
  type HeroSoundProfile,
  type SkillSounds,
  type SoundSlot,
  type SoundStage,
  type StageSound,
  type VoiceEvent,
} from '#content/combat/hero-sounds/catalog.ts';
import type { CombatSoundId } from '#content/combat/sound-assets.ts';
import type { CombatMatch } from '#game/combat/combat-match.ts';
import type { Skill } from '#game/combat/combat-state.ts';

/**
 * What the match asks to be heard in one update, for the player in `slot`: the hero's generated
 * sounds stage by stage (docs/architecture/AUDIO.md), and the shared synthesized clips where a
 * hero has none adopted. Random values (pitch, voice chance) come from the host.
 */
export type CombatSoundView = Pick<CombatMatch, 'tick' | 'actions' | 'runners' | 'healthChanges'> &
  Partial<Pick<CombatMatch, 'areaImpacts' | 'knockouts'>>;

export interface SoundRequest {
  /** A generated sound with adopted takes (src/content/combat/sound-takes.json). */
  readonly sound?: string;
  /** The synthesized clip to play when `sound` is absent or not loaded yet. */
  readonly clip?: CombatSoundId;
  readonly volume: number;
  readonly speed?: number;
  readonly voiceLimit?: number;
  /** Seconds after now. */
  readonly delay?: number;
  /** A hero's voice: one at a time per owner; `interrupt` cuts the one playing (a knockout). */
  readonly voice?: { readonly owner: number; readonly interrupt: boolean };
}

/** Later than this, an event passes in silence. */
const lateSeconds = 0.3;
/** A record of the same skill this soon after the first belongs to the same cast. */
const followSeconds = 2.5;
/** The level of a generated take (each is brought to the same loudness when adopted). */
const takeLevel = 0.5;
const voiceLevel = 0.6;
const slotKeys = ['q', 'w', 'e', 'r'] as const;
const contactSounds = {
  repeated: { volume: 0.17, pitch: 1.32, gapSeconds: 0.6 },
  light: { volume: 0.36, pitch: 1.15, gapSeconds: 4 / 30 },
  heavy: { volume: 0.58, pitch: 0.83, gapSeconds: 5 / 30 },
} as const;
/** Minimum spacing of one skill's contact sound. */
const hitGap = { hit: 0.075, repeat: 0.14, dot: 0.5, ally: 0.2 } as const;

const slotOf = (skill: Skill | 'basic' | undefined): SoundSlot | undefined =>
  skill === undefined ? undefined : skill === 'basic' ? 'basic' : slotKeys[skill];

function skillSounds(
  profile: HeroSoundProfile | undefined,
  shield: boolean,
  slot: SoundSlot | undefined,
  step?: number,
): SkillSounds | undefined {
  if (!profile || !slot) return undefined;
  const base = (shield && profile.forms?.shield?.[slot]) || profile[slot];
  const extra = step === undefined ? undefined : base?.steps?.[step - 1];
  return extra ? { ...base, ...extra } : base;
}

const adoptedIn = (sound: StageSound | undefined) => stageIds(sound).some(soundAdopted);

function anyAdopted(skill: SkillSounds | undefined) {
  if (!skill) return false;
  return [skill, ...(skill.steps ?? [])].some((stages) =>
    soundStages.some((stage) => adoptedIn(stages[stage])),
  );
}

/** The far edge of hearing and how quickly a sound fades toward it. */
function falloff(distance: number, range: number) {
  if (distance <= 4) return 1;
  if (distance >= range) return 0;
  return ((range - distance) / (range - 4)) ** 1.6;
}

interface ActionState {
  readonly follow: boolean;
  readonly shield: boolean;
  readonly stages: Set<string>;
}

export function createCombatSounds(tickRate: number, random: () => number) {
  let actions = new WeakMap<object, ActionState>();
  let seen = new WeakSet<object>();
  let lastCast = new Map<string, number>();
  let lastHit = new Map<string, number>();
  let voiceAt = new Map<number, number>();
  let attackVoiceAt = -Infinity;
  let hurtAt = -Infinity;
  let lastContactTick = -Infinity;
  let lastContactVolume = 0;

  function reset() {
    actions = new WeakMap();
    seen = new WeakSet();
    lastCast = new Map();
    lastHit = new Map();
    voiceAt = new Map();
    attackVoiceAt = hurtAt = lastContactTick = -Infinity;
    lastContactVolume = 0;
  }

  function collect(view: CombatSoundView, slot: number, emit: boolean) {
    const out: SoundRequest[] = [];
    const { tick } = view;
    const listener = view.runners[slot];
    const seconds = (ticks: number) => ticks / tickRate;
    const late = (at: number) => !emit || seconds(tick - at) > lateSeconds;
    /** Role and distance from the listener: their own sounds stay whole. */
    function heard(source: number | null, at: { x: number; z: number } | undefined, range: number) {
      if (source === slot) return 1;
      const runner = source === null ? undefined : view.runners[source];
      const role = runner && listener && runner.team === listener.team ? 0.55 : 0.85;
      if (!listener || !at || !Number.isFinite(listener.x)) return role;
      return role * falloff(Math.hypot(at.x - listener.x, at.z - listener.z), range);
    }
    const jitter = (amount: number) => (amount ? 1 + (random() * 2 - 1) * amount : 1);

    function play(
      sound: StageSound | undefined,
      volume: number,
      pitch: number,
      clip?: CombatSoundId,
    ) {
      if (!(volume > 0)) return;
      let first = true;
      for (const ref of sound === undefined ? [] : Array.isArray(sound) ? sound : [sound]) {
        const layer =
          typeof ref === 'string'
            ? { id: ref }
            : (ref as { id: string; delay?: number; volume?: number });
        if (!soundAdopted(layer.id)) continue;
        out.push({
          sound: layer.id,
          volume: volume * (layer.volume ?? 1),
          speed: jitter(pitch),
          ...(layer.delay ? { delay: layer.delay } : {}),
          ...(first && clip ? { clip } : {}),
        });
        first = false;
      }
    }

    function voice(owner: number, event: VoiceEvent, volume: number, interrupt = false) {
      const runner = view.runners[owner];
      const ids = (heroSounds(runner?.hero)?.voice?.[event] ?? []).filter(soundAdopted);
      if (!ids.length || !(volume > 0)) return false;
      if (!interrupt && seconds(tick - (voiceAt.get(owner) ?? -Infinity)) < 0.6) return false;
      voiceAt.set(owner, tick);
      const id = ids[Math.min(ids.length - 1, Math.floor(random() * ids.length))]!;
      out.push({ sound: id, volume: volume * voiceLevel, voice: { owner, interrupt } });
      return true;
    }

    // --- Casts: every stage of a cast is heard once, at its own tick. -------------------------
    for (const action of view.actions) {
      const owner = view.runners[action.slot];
      const profile = heroSounds(action.hero);
      let state = actions.get(action);
      if (!state) {
        const key = `${action.slot}:${action.skill}`;
        const previous = lastCast.get(key);
        state = {
          follow:
            action.skill !== 'basic' &&
            action.comboStep === undefined &&
            previous !== undefined &&
            seconds(action.tick - previous) <= followSeconds,
          shield: Boolean(owner?.heroView.shieldMode),
          stages: new Set(),
        };
        actions.set(action, state);
        if (!state.follow) lastCast.set(key, action.tick);
      }
      const { stages } = state;
      const due = (stage: string, at: number | undefined) => {
        if (at === undefined || at > tick || stages.has(stage)) return false;
        stages.add(stage);
        if (late(at)) return false;
        return stage === 'cast' || action.cancelledAt === undefined || action.cancelledAt > at;
      };
      const slotKey = slotOf(action.skill);
      const sounds = skillSounds(profile, state.shield, slotKey, action.comboStep);
      const basic = action.skill === 'basic';
      const own = action.slot === slot;
      const release = action.sound.tick;
      if (!anyAdopted(sounds)) {
        if (due('release', release)) {
          const volume = (own ? 0.55 : 0.24) * (basic ? 0.55 : 1);
          out.push({
            clip: action.sound.clip,
            volume,
            speed: action.skill === 3 ? 0.78 : basic ? 1.18 : 1,
          });
        }
        continue;
      }
      const range = action.skill === 3 ? 26 : 18;
      const at = owner ?? action.from;
      const level = takeLevel * heard(action.slot, at, range);
      const pitch = basic ? 0.05 : action.skill === 3 ? 0 : 0.025;
      const stage = (
        name: SoundStage,
        when: number | undefined,
        volume = level,
        clip?: CombatSoundId,
      ) => {
        if (due(name, when)) play(sounds![name], volume, pitch, clip);
      };
      if (state.follow) stage('follow', action.tick);
      else {
        stage('cast', action.tick);
        stage('release', release, basic && own ? level * 0.65 : level, action.sound.clip);
        // The cast's voice: the player's own shout, or anyone's ultimate.
        if (due('voice', action.tick)) {
          if (action.skill === 3) {
            const distance =
              owner && listener ? Math.hypot(owner.x - listener.x, owner.z - listener.z) : 0;
            const ally = owner && listener && owner.team === listener.team;
            voice(
              action.slot,
              'ult',
              own ? 1 : ally ? 0.7 * falloff(distance, 22) : 0.85 * falloff(distance, 24),
            );
          } else if (own) {
            const [chance, gap] = basic ? [0.22, 4] : [0.5, 2.8];
            if (
              seconds(tick - attackVoiceAt) >= gap &&
              random() < chance &&
              voice(slot, 'attack', basic ? 0.9 : 0.95)
            )
              attackVoiceAt = tick;
          }
        }
      }
      const motion = typeof action.motionImpact === 'object' ? action.motionImpact.tick : undefined;
      stage('impact', action.fieldImpactTick ?? motion);
      if (action.fieldPulse && action.fieldTicks) {
        for (let k = 1; k * action.fieldPulse <= action.fieldTicks; k++) {
          if (due(`pulse${k}`, action.tick + k * action.fieldPulse))
            play(sounds!.pulse, level * 0.55, pitch);
        }
        stage('end', action.tick + action.fieldTicks);
      }
    }

    // --- Leaps, area events and hero cues. ------------------------------------------------------
    for (const runner of view.runners) {
      const profile = heroSounds(runner.hero);
      const leap = runner.leap;
      if (leap && !seen.has(leap)) {
        seen.add(leap);
        if (emit && seconds(leap.elapsed) <= lateSeconds) {
          const sounds = skillSounds(
            profile,
            Boolean(runner.heroView.shieldMode),
            slotKeys[leap.skill],
          );
          play(sounds?.leap, takeLevel * heard(runner.slot, runner, 18), 0.025);
        }
      }
      for (const cue of runner.heroView.soundCues ?? []) {
        if (seen.has(cue) || cue.tick > tick) continue;
        seen.add(cue);
        if (late(cue.tick)) continue;
        const sound = profile?.cues?.[cue.clip];
        if (adoptedIn(sound))
          play(sound, takeLevel * 0.7 * heard(runner.slot, runner, 18), 0.05, cue.clip);
        else out.push({ clip: cue.clip, volume: runner.slot === slot ? 0.28 : 0.14 });
      }
    }
    const areas = new Set<string>();
    for (const area of view.areaImpacts ?? []) {
      if (seen.has(area) || area.tick > tick) continue;
      seen.add(area);
      const key = `${area.slot}:${area.skill}:${area.tick}`;
      if (late(area.tick) || areas.has(key)) continue;
      areas.add(key);
      const runner = view.runners[area.slot];
      const sounds = skillSounds(
        heroSounds(runner?.hero),
        Boolean(runner?.heroView.shieldMode),
        slotKeys[area.skill],
      );
      play(
        sounds?.impact,
        takeLevel * heard(area.slot, area, area.skill === 3 ? 26 : 18),
        area.skill === 3 ? 0 : 0.025,
      );
    }

    // --- Contacts: one sound per skill and kind each update, the heaviest; shared thuds otherwise.
    let contact: (typeof contactSounds)[keyof typeof contactSounds] | undefined;
    let heal = false;
    let hurt = false;
    const groups = new Map<
      string,
      {
        sound: StageSound;
        stage: keyof typeof hitGap;
        source: number;
        at: { x: number; z: number };
        weight: number;
        count: number;
        skill: Skill | 'basic' | undefined;
      }
    >();
    for (const change of view.healthChanges) {
      const displayTick = change.displayTick ?? change.tick;
      if (seen.has(change) || displayTick > tick) continue;
      seen.add(change);
      if (
        (change.displayTick !== undefined &&
          typeof change.target === 'number' &&
          view.runners[change.target]?.respawn) ||
        late(displayTick)
      )
        continue;
      const attacker = change.from === null ? undefined : view.runners[change.from];
      const sounds = skillSounds(
        heroSounds(attacker?.hero),
        Boolean(attacker?.heroView.shieldMode),
        slotOf(change.skill),
      );
      const stage: keyof typeof hitGap =
        change.amount > 0
          ? 'ally'
          : change.lingering
            ? 'dot'
            : change.impact === 'repeated' && sounds?.repeat !== undefined
              ? 'repeat'
              : 'hit';
      const sound = sounds?.[stage];
      const involved = change.target === slot || change.from === slot;
      if (
        change.amount < 0 &&
        change.target === slot &&
        !change.lingering &&
        change.impact !== 'repeated' &&
        listener?.stats &&
        -change.amount >= listener.stats.hp * 0.07
      )
        hurt = true;
      if (
        change.from !== null &&
        sound !== undefined &&
        (adoptedIn(sound) || (Array.isArray(sound) && !sound.length))
      ) {
        const key = `${change.from}:${change.skill}:${stage}`;
        const group = groups.get(key);
        const weight = Math.abs(change.amount);
        if (!group)
          groups.set(key, {
            sound,
            stage,
            source: change.from,
            at: change,
            weight,
            count: 1,
            skill: change.skill,
          });
        else {
          group.count++;
          if (weight > group.weight) Object.assign(group, { weight, at: change });
        }
        continue;
      }
      if (!involved) continue;
      if (change.amount > 0) heal = true;
      else if (change.amount < 0) {
        const candidate = contactSounds[change.impact ?? 'light'];
        if (!contact || candidate.volume > contact.volume) contact = candidate;
      }
    }
    for (const [key, group] of groups) {
      if (seconds(tick - (lastHit.get(key) ?? -Infinity)) < hitGap[group.stage]) continue;
      lastHit.set(key, tick);
      const crowd = Math.min(1.2, 1 + 0.05 * (group.count - 1));
      const scale = group.stage === 'dot' ? 0.6 : group.stage === 'repeat' ? 0.75 : 1;
      const range = group.skill === 3 ? 26 : 18;
      play(
        group.sound,
        takeLevel * scale * crowd * heard(group.source, group.at, range),
        group.skill === 3 ? 0 : 0.05,
      );
    }
    // One shared contact sound per update, with one extra voice available over ordinary releases.
    if (
      contact &&
      (seconds(tick - lastContactTick) >= contact.gapSeconds || contact.volume > lastContactVolume)
    ) {
      out.push({ clip: 'impact', volume: contact.volume, speed: contact.pitch, voiceLimit: 10 });
      lastContactTick = tick;
      lastContactVolume = contact.volume;
    }
    if (heal) out.push({ clip: 'ward', volume: 0.32, speed: 1.24 });

    // --- Voices: hurt and knockouts. ---------------------------------------------------------
    if (hurt && listener) {
      const gap = listener.hp < listener.stats.hp * 0.25 ? 1.2 : 2.2;
      if (seconds(tick - hurtAt) >= gap && voice(slot, 'hurt', 1)) hurtAt = tick;
    }
    for (const knockout of view.knockouts ?? []) {
      if (seen.has(knockout) || knockout.tick > tick) continue;
      seen.add(knockout);
      if (late(knockout.tick)) continue;
      const victim = view.runners[knockout.victim];
      if (!victim) continue;
      const ally = listener && victim.team === listener.team;
      const distance = listener ? Math.hypot(victim.x - listener.x, victim.z - listener.z) : 0;
      const volume = knockout.victim === slot ? 1 : 0.7 * falloff(distance, ally ? 22 : 20);
      voice(knockout.victim, 'ko', volume, true);
    }
    return out;
  }

  return {
    reset,
    /** Consume what has already happened by `view.tick` without playing it (a seek or resume). */
    skipPast(view: CombatSoundView, slot = -1) {
      collect(view, slot, false);
      voiceAt = new Map();
      attackVoiceAt = hurtAt = -Infinity;
    },
    update: (view: CombatSoundView, slot: number) => collect(view, slot, true),
  };
}
