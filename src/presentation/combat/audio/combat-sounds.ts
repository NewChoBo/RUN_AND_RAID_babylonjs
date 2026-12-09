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
} from '#content/combat/hero-sounds/catalog.ts';
import type { CombatSoundId } from '#content/combat/sound-assets.ts';
import type { CombatMatch } from '#game/combat/combat-match.ts';
import type { Skill } from '#game/combat/combat-state.ts';

/**
 * What the match asks to be heard in one update, for the player in `slot`: the hero's generated
 * sounds stage by stage (docs/architecture/AUDIO.md), and the shared synthesized clips where a
 * hero has none adopted. Random values (pitch, voice chance) come from the host.
 */
export type CombatSoundView = Pick<
  CombatMatch,
  'tick' | 'actions' | 'combatants' | 'healthChanges'
> &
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
  let lastContactTick = -Infinity;
  let lastContactVolume = 0;

  function reset() {
    actions = new WeakMap();
    seen = new WeakSet();
    lastCast = new Map();
    lastHit = new Map();
    voiceAt = new Map();
    attackVoiceAt = lastContactTick = -Infinity;
    lastContactVolume = 0;
  }

  function collect(view: CombatSoundView, slot: number, emit: boolean) {
    const out: SoundRequest[] = [];
    const { tick } = view;
    const listener = view.combatants[slot];
    const seconds = (ticks: number) => ticks / tickRate;
    const late = (at: number) => !emit || seconds(tick - at) > lateSeconds;
    /** Role and distance from the listener: their own sounds stay whole. */
    function heard(source: number | null, at: { x: number; z: number } | undefined, range: number) {
      if (source === slot) return 1;
      const combatant = source === null ? undefined : view.combatants[source];
      const role = combatant && listener && combatant.team === listener.team ? 0.55 : 0.85;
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

    function voice(owner: number, lines: readonly string[], volume: number) {
      const ids = lines.filter(soundAdopted);
      if (!ids.length || !(volume > 0)) return false;
      if (seconds(tick - (voiceAt.get(owner) ?? -Infinity)) < 0.6) return false;
      voiceAt.set(owner, tick);
      const id = ids[Math.min(ids.length - 1, Math.floor(random() * ids.length))]!;
      out.push({ sound: id, volume: volume * voiceLevel, voice: { owner, interrupt: false } });
      return true;
    }

    // --- Casts: every stage of a cast is heard once, at its own tick. -------------------------
    for (const action of view.actions) {
      const owner = view.combatants[action.slot];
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
      const lines = slotKey && slotKey !== 'basic' ? profile?.voice?.[slotKey] : undefined;
      if (lines && !state.follow && (action.comboStep ?? 1) === 1 && due('voice', action.tick)) {
        if (slotKey === 'r') {
          const distance =
            owner && listener ? Math.hypot(owner.x - listener.x, owner.z - listener.z) : 0;
          const ally = owner && listener && owner.team === listener.team;
          voice(
            action.slot,
            lines,
            own ? 1 : ally ? 0.7 * falloff(distance, 22) : 0.85 * falloff(distance, 24),
          );
        } else if (
          own &&
          seconds(tick - attackVoiceAt) >= 2.8 &&
          random() < 0.5 &&
          voice(slot, lines, 0.95)
        ) {
          attackVoiceAt = tick;
        }
      }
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
      }
      const motion = typeof action.motionImpact === 'object' ? action.motionImpact.tick : undefined;
      stage('impact', action.fieldImpactTick ?? motion);
      if (action.fieldPulse && action.fieldTicks) {
        const first = action.fieldFirstPulse ?? action.fieldPulse;
        for (let k = 1; first + (k - 1) * action.fieldPulse <= action.fieldTicks; k++) {
          if (due(`pulse${k}`, action.tick + first + (k - 1) * action.fieldPulse))
            play(sounds!.pulse, level * 0.55, pitch);
        }
        stage('end', action.tick + action.fieldTicks);
      }
    }

    // --- Leaps, area events and hero cues. ------------------------------------------------------
    for (const combatant of view.combatants) {
      const profile = heroSounds(combatant.hero);
      const leap = combatant.leap;
      if (leap && !seen.has(leap)) {
        seen.add(leap);
        if (emit && seconds(leap.elapsed) <= lateSeconds) {
          const sounds = skillSounds(
            profile,
            Boolean(combatant.heroView.shieldMode),
            slotKeys[leap.skill],
          );
          play(sounds?.leap, takeLevel * heard(combatant.slot, combatant, 18), 0.025);
        }
      }
      for (const cue of combatant.heroView.soundCues ?? []) {
        if (seen.has(cue) || cue.tick > tick) continue;
        seen.add(cue);
        if (late(cue.tick)) continue;
        const sound = profile?.cues?.[cue.clip];
        if (adoptedIn(sound))
          play(sound, takeLevel * 0.7 * heard(combatant.slot, combatant, 18), 0.05, cue.clip);
        else out.push({ clip: cue.clip, volume: combatant.slot === slot ? 0.28 : 0.14 });
      }
    }
    const areas = new Set<string>();
    for (const area of view.areaImpacts ?? []) {
      if (seen.has(area) || area.tick > tick) continue;
      seen.add(area);
      const key = `${area.slot}:${area.skill}:${area.tick}`;
      if (late(area.tick) || areas.has(key)) continue;
      areas.add(key);
      const combatant = view.combatants[area.slot];
      const sounds = skillSounds(
        heroSounds(combatant?.hero),
        Boolean(combatant?.heroView.shieldMode),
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
          view.combatants[change.target]?.respawn) ||
        late(displayTick)
      )
        continue;
      const attacker = change.from === null ? undefined : view.combatants[change.from];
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

    return out;
  }

  return {
    reset,
    /** Consume what has already happened by `view.tick` without playing it (a seek or resume). */
    skipPast(view: CombatSoundView, slot = -1) {
      collect(view, slot, false);
      voiceAt = new Map();
      attackVoiceAt = -Infinity;
    },
    update: (view: CombatSoundView, slot: number) => collect(view, slot, true),
  };
}
