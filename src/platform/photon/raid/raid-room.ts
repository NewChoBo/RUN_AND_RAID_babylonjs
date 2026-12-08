import { isRealtimeError, type RealtimeClient } from '@photonengine/realtime-core';
import { PhotonSession } from '../photon-session.ts';
import { RAID_ROOM_CAPACITY } from '#content/raid/session/match-format.ts';
import { RAID_RULES_VERSION } from '#game/raid/raid-version.ts';
import type { RaidBattleLoadout } from '#content/raid/draft/draft-loadout.ts';
import {
  advanceRaidDraft,
  nextRaidHost,
  readDraftSnapshot,
  isPlayableRaidRoster,
  draftMembers,
  draftTeammates,
  pickNumber,
  type DraftSeat,
  type DraftClock,
  type RaidSeat,
} from '#game/raid/session/raid-draft.ts';
import {
  isRaidChatChannel,
  raidChatText,
  type RaidChatChannel,
} from '#game/raid/session/raid-chat.ts';
import type { RaidCommandName } from '#game/raid/session/raid-command.ts';
import type { RaidFrames } from '#game/raid/session/raid-round.ts';
import {
  RAID_RESUME_PROTOCOL,
  RAID_RESUME_WINDOW_MS,
  raidResumeLifetime,
  type RaidResumeSource,
  type RaidResumeState,
  type RaidResumeTicket,
} from '#game/raid/session/raid-resume.ts';
import { RAID_HZ, ROUND_TICKS } from '#game/raid/raid-rules.ts';
import { isOriginalRaidHero } from '#game/raid/heroes/hero-id.ts';
import type { RaidHero } from '#game/raid/raid-match.ts';

// Live peers must handle the same pause and host-handoff rules.
const lobbyName = 'raid-' + RAID_RULES_VERSION + '-' + RAID_RESUME_PROTOCOL;
const event = {
  start: 10,
  intent: 11,
  frames: 12,
  pick: 13,
  draft: 14,
  syncDraft: 15,
  chat: 16,
  prefer: 17,
  ping: 18,
  pause: 19,
  catchUp: 20,
  history: 21,
  caughtUp: 22,
} as const;
const hostProperty = 'raidHost';
const retryMs = 1_500;
const historyChunkChars = 24_000;
const pingIntervalMs = 4_000;
const pingMaxAgeMs = 8_000;
export type RoomError =
  'connectError' | 'roomUnavailable' | 'roomEnded' | 'syncError' | 'resumeExpired';
export type RaidEntry = 'host' | 'join' | 'quick';
export interface RaidRoomCallbacks {
  waiting(count: number): void;
  chat(actor: number, text: string, channel: RaidChatChannel, pick: number): void;
  lobby(seats: DraftSeat[], self: number, host: boolean, clock: DraftClock | null): void;
  prepareRound?(seats: RaidSeat[]): Promise<void>;
  start(seats: RaidSeat[], self: number, host: boolean, resume?: RaidResumeState): void;
  ticket?(ticket: RaidResumeTicket): void;
  reconnecting?(): void;
  resumeState?(actor: number): RaidResumeSource | undefined;
  solo(hero: RaidHero, outfit?: string, rageLoadout?: RaidBattleLoadout): void;
  intent(sender: number, data: unknown): void;
  frames(data: unknown): void;
  pause(paused: boolean): void;
  membership(departed: readonly number[], hostChanged: boolean): void;
  closed(reason: RoomError): void;
}
interface Reconnection {
  readonly ticket: RaidResumeTicket;
  readonly deadline: number;
  batches: unknown[];
  request: string;
  progressAt: number;
}
export class RaidRoom {
  #session?: PhotonSession;
  #client?: RealtimeClient;
  #connecting = false;
  readonly #appId: string;
  readonly #code: string;
  readonly #callbacks: RaidRoomCallbacks;
  readonly #entry: RaidEntry;
  readonly #user: string;
  #closed = false;
  #completed = false;
  #joined = false;
  #host = 0;
  #roster: RaidSeat[] = [];
  #pendingRound?: Array<() => void>;
  readonly #departed = new Set<number>();
  #ticket?: RaidResumeTicket;
  #recovery?: Reconnection;
  #resumeTimer?: ReturnType<typeof setTimeout>;
  #draft: DraftSeat[] = [];
  #clock: DraftClock | null = null;
  #draftTimer: ReturnType<typeof setTimeout> | undefined;
  #seq = 0;
  #pingSeq = 0;
  #pingSentAt = -Infinity;
  #pingPending = false;
  #pingSample: { ms: number; sentAt: number } | null = null;
  #clearPing = () => {
    this.#pingSentAt = -Infinity;
    this.#pingPending = false;
    this.#pingSample = null;
  };
  #timer: ReturnType<typeof setTimeout> | undefined;
  constructor(
    appId: string,
    code: string,
    entry: RaidEntry,
    callbacks: RaidRoomCallbacks,
    resume?: RaidResumeTicket,
  ) {
    this.#callbacks = callbacks;
    this.#entry = entry;
    this.#appId = appId;
    this.#code = code;
    this.#user = resume?.user ?? crypto.randomUUID();
    if (resume) {
      this.#ticket = resume;
      this.#roster = resume.seats;
      this.#recovery = {
        ticket: resume,
        deadline: Math.min(resume.expiresAt, Date.now() + RAID_RESUME_WINDOW_MS),
        batches: [],
        request: '',
        progressAt: -Infinity,
      };
    }
    globalThis.document?.addEventListener('visibilitychange', this.#clearPing);
    if (this.#recovery) this.#scheduleRejoin();
    else this.#timer = setTimeout(() => this.fail('connectError'), 18000);
    this.#connect();
  }
  #connect() {
    if (this.#connecting || this.#closed) return;
    this.#connecting = true;
    this.#session?.close();
    this.#client = undefined;
    const session = new PhotonSession();
    this.#session = session;
    let entering = false;
    void session
      .open(
        this.#appId,
        this.#user,
        (client, signal) => this.#bind(client, signal),
        (client) => {
          entering = true;
          if (this.#recovery) return client.joinRoom(this.#recovery.ticket.room, { rejoin: true });
          const options = {
            maxPlayers: RAID_ROOM_CAPACITY,
            isVisible: this.#entry === 'quick',
            lobbyName,
            playerTtlMs: this.#callbacks.ticket ? RAID_RESUME_WINDOW_MS : 0,
          };
          if (this.#entry === 'quick')
            return client.joinRandomOrCreateRoom(options, {
              maxPlayers: RAID_ROOM_CAPACITY,
              lobbyName,
            });
          const name = lobbyName + '-' + this.#code;
          return this.#entry === 'host' ? client.createRoom(name, options) : client.joinRoom(name);
        },
      )
      .catch((error) => {
        if (this.#closed || session !== this.#session) return;
        this.#client = undefined;
        if (this.#recovery) {
          if (
            isRealtimeError(error) &&
            (error.code === 'roomNotFound' || error.code === 'rejoinNotFound')
          )
            this.fail('resumeExpired');
        } else this.fail(entering ? 'roomUnavailable' : 'connectError');
      })
      .finally(() => {
        if (session === this.#session) this.#connecting = false;
      });
  }
  #bind(client: RealtimeClient, signal: AbortSignal) {
    this.#client = client;
    const options = { signal };
    const callbacks = this.#callbacks;
    const entry = this.#entry;
    client.on(
      'roomJoined',
      () => {
        if (this.#closed) return;
        this.#clearPing();
        this.#joined = true;
        clearTimeout(this.#timer);
        if (this.#recovery) {
          if (this.self !== this.#recovery.ticket.actor) this.fail('resumeExpired');
          else this.#requestHistory();
        } else this.#membershipChanged(true);
      },
      options,
    );
    client.on(
      'playerJoined',
      ({ player: actor }) => {
        if (this.#closed || this.#recovery || actor.number === this.self) return;
        if (this.#roster.some((seat) => seat.actor === actor.number)) {
          this.#deliverRound(() => {
            if (this.#departed.delete(actor.number))
              this.#callbacks.membership([...this.#departed], false);
          });
          return;
        }
        // A join already in flight can arrive while the master closes the room.
        if (
          this.host &&
          this.#roster.length &&
          !this.#roster.some((seat) => seat.actor === actor.number)
        )
          client.sendEvent(event.start, JSON.stringify(this.#roster), {
            targetPlayers: [actor.number],
          });
        else this.#membershipChanged();
      },
      options,
    );
    client.on(
      'playerLeft',
      ({ playerNumber }) => {
        if (this.#closed || this.#recovery) return;
        if (!this.#roster.length) {
          this.#membershipChanged();
          return;
        }
        const live = this.#liveActors();
        this.#deliverRound(() => this.#roundDeparture(playerNumber, live));
      },
      options,
    );
    client.on(
      'disconnected',
      () => {
        this.#clearPing();
        if (this.#joined) this.#connectionLost();
      },
      options,
    );
    client.onAnyEvent(({ code, data: raw, senderNumber: sender }) => {
      if (code === event.ping) {
        if (
          this.#pingPending &&
          sender === this.self &&
          raw === String(this.#pingSeq) &&
          !globalThis.document?.hidden &&
          client.isInRoom
        ) {
          this.#pingPending = false;
          const elapsed = performance.now() - this.#pingSentAt;
          if (elapsed < pingMaxAgeMs)
            this.#pingSample = { ms: Math.round(elapsed), sentAt: this.#pingSentAt };
        }
        return;
      }
      if (
        this.#closed ||
        !this.#joined ||
        typeof raw !== 'string' ||
        raw.length > (code === event.intent ? 512 : 64000)
      )
        return;
      let data: unknown;
      try {
        data = JSON.parse(raw);
      } catch {
        return;
      }
      if (code === event.history || code === event.caughtUp) {
        this.#receiveHistory(code, sender, data);
        return;
      }
      if (this.#recovery) return;
      if (code === event.catchUp) {
        this.#deliverRound(() => this.#sendHistory(sender, data));
        return;
      }
      if (code === event.chat) {
        this.#deliverRound(() => this.#receiveChat(sender, data));
        return;
      }
      if (!this.#roster.length) {
        if (code === event.pick || code === event.prefer) {
          // A late command from a dissolved quick match must not affect its replacement.
          if (!data || typeof data !== 'object' || !('lineup' in data) || !('value' in data))
            return;
          const lineup = this.#lineup();
          if (lineup === undefined || data.lineup !== lineup) return;
          data = data.value;
        }
        const master = client.room?.masterClientNumber;
        if (
          this.self === master &&
          (code === event.pick || code === event.prefer || code === event.syncDraft)
        ) {
          this.#lobby(code, sender, data);
          return;
        }
        if (code === event.draft && sender === master && this.self !== master) {
          const snapshot = readDraftSnapshot(data, performance.now());
          if (
            !snapshot ||
            !snapshot.seats.some((s) => s.actor === this.self) ||
            !this.#includesQuickGroup(snapshot.seats)
          )
            return;
          this.#draft = snapshot.seats;
          this.#clock = snapshot.clock;
          callbacks.lobby(this.#draft, this.self, false, this.#clock);
          return;
        }
      }
      if (
        code === event.start &&
        !this.#roster.length &&
        sender === client.room?.masterClientNumber
      ) {
        if (
          !isPlayableRaidRoster(data) ||
          !this.#includesQuickGroup(data) ||
          !data.some((s) => s.actor === this.self) ||
          !data.some((s) => s.actor === sender)
        )
          this.fail('roomUnavailable');
        else this.#begin(data, sender);
      } else if (
        this.#roster.length &&
        (code === event.intent || code === event.frames || code === event.pause)
      ) {
        this.#deliverRound(() => {
          if (code === event.intent) {
            if (this.host && !this.#departed.has(sender)) callbacks.intent(sender, data);
            return;
          }
          if (sender !== this.#host || this.host) return;
          if (code === event.frames) callbacks.frames(data);
          else if (entry !== 'quick' && typeof data === 'boolean') callbacks.pause(data);
        });
      }
    }, options);
  }
  get self() {
    return this.#client?.localPlayer.number ?? 0;
  }
  get host() {
    return this.#host > 0 && this.self === this.#host;
  }
  get canPause() {
    return (
      this.#entry !== 'quick' &&
      !!this.#roster.length &&
      this.host &&
      !this.#closed &&
      !this.#recovery
    );
  }
  playerName(actor: number) {
    return this.#client?.room?.players.find((player) => player.number === actor)?.name;
  }
  // SDK getRtt() has no sample time. A self-addressed game-server echo lets us
  // match its reply even if two requests have the same RTT or the tab was hidden.
  pingMs(): number | null {
    if (this.#closed || !this.#joined || globalThis.document?.hidden || !this.#client?.isInRoom)
      return null;
    const now = performance.now();
    if (now - this.#pingSentAt >= (this.#pingPending ? pingMaxAgeMs : pingIntervalMs)) {
      this.#pingPending = true;
      this.#pingSentAt = now;
      this.#client?.sendEvent(event.ping, String(++this.#pingSeq), { targetPlayers: [this.self] });
    }
    return this.#pingSample && now - this.#pingSample.sentAt < pingMaxAgeMs
      ? this.#pingSample.ms
      : null;
  }
  #members() {
    return draftMembers(this.#draft, this.#liveActors());
  }
  #liveActors() {
    return (this.#client?.room?.players ?? [])
      .filter((actor) => !actor.isInactive)
      .map((actor) => actor.number);
  }
  #includesQuickGroup(seats: DraftSeat[]) {
    if (this.#entry !== 'quick') return true;
    const actors = this.#liveActors();
    return (
      seats.length === RAID_ROOM_CAPACITY &&
      actors.length === RAID_ROOM_CAPACITY &&
      actors.every((actor) => seats.some((s) => s.actor === actor))
    );
  }
  #lineup() {
    if (this.#entry !== 'quick') return '';
    if (this.#includesQuickGroup(this.#draft)) return this.#draft.map((s) => s.actor).join(',');
    return undefined;
  }
  #membershipChanged(joined = false) {
    if (this.#closed || !this.#joined || this.#roster.length) return;
    const count = this.#liveActors().length;
    if (this.#entry === 'quick' && count < RAID_ROOM_CAPACITY) {
      clearTimeout(this.#draftTimer);
      this.#draft = [];
      this.#clock = null;
      this.#callbacks.waiting(count);
      return;
    }
    const master = this.#client?.room?.masterClientNumber ?? 0;
    if (this.self === master) this.#lobby();
    else if (joined || this.#entry === 'quick')
      this.#client?.sendEvent(event.syncDraft, 'null', { targetPlayers: [master] });
  }
  #lobby(code?: number, sender?: number, data?: unknown) {
    if (
      !this.#joined ||
      this.#roster.length ||
      this.#closed ||
      this.self !== (this.#client?.room?.masterClientNumber ?? 0)
    )
      return;
    const members = this.#members();
    if (this.#entry === 'quick' && members.length !== RAID_ROOM_CAPACITY) return;
    clearTimeout(this.#draftTimer);
    this.#draft = members;
    const now = performance.now();
    const intent =
      sender !== undefined && (code === event.pick || code === event.prefer)
        ? ({
            actor: sender,
            action: code === event.pick ? 'pick' : 'prefer',
            payload: data,
          } as const)
        : undefined;
    const draft = advanceRaidDraft(this.#draft, this.#clock, now, intent);
    this.#clock = draft.clock;
    if (draft.start) {
      this.start();
      return;
    }
    const remaining = this.#clock ? Math.max(0, this.#clock.endsAt - now) : null;
    if (remaining !== null)
      this.#draftTimer = setTimeout(() => this.#lobby(), Math.ceil(remaining));
    this.#client?.sendEvent(
      event.draft,
      JSON.stringify({ seats: this.#draft, turn: this.#clock?.actor ?? null, remaining }),
    );
    this.#callbacks.lobby(this.#draft, this.self, true, this.#clock);
  }
  #choose(code: number, hero: RaidHero | null, outfit?: string, rageLoadout?: RaidBattleLoadout) {
    if (!this.#joined || this.#roster.length || this.#closed) return;
    const lineup = this.#lineup();
    if (lineup === undefined) return;
    const master = this.#client?.room?.masterClientNumber ?? 0;
    const choice = hero === null ? null : { hero, outfit, rageLoadout };
    if (this.self === master) this.#lobby(code, this.self, choice);
    else
      this.#client?.sendEvent(code, JSON.stringify({ lineup, value: choice }), {
        targetPlayers: [master],
      });
  }
  pick(hero: RaidHero | null, outfit?: string, rageLoadout?: RaidBattleLoadout) {
    this.#choose(event.pick, hero, outfit, rageLoadout);
  }
  prefer(hero: RaidHero, outfit?: string, rageLoadout?: RaidBattleLoadout) {
    this.#choose(event.prefer, hero, outfit, rageLoadout);
  }
  #chatSeats() {
    if (this.#roster.length) return this.#roster;
    if (this.#entry === 'quick' && !this.#includesQuickGroup(this.#draft)) return [];
    return this.#members();
  }
  #receiveChat(sender: number, data: unknown) {
    if (
      !data ||
      typeof data !== 'object' ||
      !('lineup' in data) ||
      !('channel' in data) ||
      !('value' in data)
    )
      return;
    const seats = this.#chatSeats();
    const own = seats.findIndex((seat) => seat.actor === this.self);
    const from = seats.findIndex((seat) => seat.actor === sender);
    const text = raidChatText(data.value);
    if (
      own < 0 ||
      from < 0 ||
      sender === this.self ||
      this.#departed.has(sender) ||
      !text ||
      !isRaidChatChannel(data.channel) ||
      (data.channel === 'team' && !draftTeammates(seats, this.self).includes(sender)) ||
      data.lineup !== seats.map((seat) => seat.actor).join(',')
    )
      return;
    this.#callbacks.chat(sender, text, data.channel, pickNumber(from));
  }
  chat(value: string, channel: RaidChatChannel): boolean {
    const text = raidChatText(value);
    if (!text || !this.#joined || this.#closed || this.#recovery || !isRaidChatChannel(channel))
      return false;
    const seats = this.#chatSeats();
    const own = seats.findIndex((seat) => seat.actor === this.self);
    if (own < 0) return false;
    const audience =
      channel === 'all' ? seats.map(({ actor }) => actor) : draftTeammates(seats, this.self);
    const targetPlayers = audience.filter(
      (actor) => actor !== this.self && !this.#departed.has(actor),
    );
    if (targetPlayers.length)
      this.#client?.sendEvent(
        event.chat,
        JSON.stringify({ lineup: seats.map((seat) => seat.actor).join(','), channel, value: text }),
        {
          targetPlayers,
        },
      );
    this.#callbacks.chat(this.self, text, channel, pickNumber(own));
    return true;
  }
  start() {
    if (
      !this.#joined ||
      this.#closed ||
      this.#roster.length ||
      this.self !== (this.#client?.room?.masterClientNumber ?? 0)
    )
      return;
    const seats = this.#members();
    const only = seats[0];
    if (
      this.#entry !== 'quick' &&
      seats.length === 1 &&
      only?.actor === this.self &&
      isOriginalRaidHero(only.hero)
    ) {
      this.#client?.room?.setOpen(false);
      this.close();
      this.#callbacks.solo(only.hero, only.outfit, only.rageLoadout);
      return;
    }
    if (!isPlayableRaidRoster(seats) || !this.#includesQuickGroup(seats)) return;
    if (this.#callbacks.ticket) {
      this.#client?.room?.setProperties({ [hostProperty]: this.self });
    }
    this.#client?.room?.setOpen(false);
    this.#client?.sendEvent(event.start, JSON.stringify(seats));
    this.#begin(seats, this.self);
  }
  #begin(roster: RaidSeat[], host: number) {
    clearTimeout(this.#draftTimer);
    this.#roster = roster;
    this.#host = host;
    if (this.#callbacks.ticket) {
      this.#ticket = {
        version: RAID_RULES_VERSION,
        room: this.#client!.room!.name,
        user: this.#user,
        actor: this.self,
        seats: roster,
        expiresAt: Date.now() + raidResumeLifetime,
        quick: this.#entry === 'quick',
      };
      this.#callbacks.ticket(this.#ticket);
    }
    if (!this.#callbacks.prepareRound) {
      this.#callbacks.start(roster, this.self, this.host);
      return;
    }
    const pending: Array<() => void> = [];
    this.#pendingRound = pending;
    void this.#prepareRound(roster, pending);
  }
  async #prepareRound(roster: RaidSeat[], pending: Array<() => void>) {
    try {
      await this.#callbacks.prepareRound?.(roster);
      if (this.#closed) return;
      this.#pendingRound = undefined;
      if (this.#recovery) return;
      this.#callbacks.start(roster, this.self, this.host);
      for (const deliver of pending) {
        if (this.#closed) break;
        deliver();
      }
    } catch {
      this.fail('syncError');
    }
  }
  // A peer can send frames or lose its host while this browser is still loading its roster.
  #deliverRound(deliver: () => void) {
    if (this.#pendingRound) this.#pendingRound.push(deliver);
    else deliver();
  }
  #roundDeparture(actor: number, observedActors: readonly number[]) {
    if (this.#departed.has(actor) || !this.#roster.some((seat) => seat.actor === actor)) return;
    this.#departed.add(actor);
    const hostChanged = actor === this.#host;
    if (hostChanged) {
      const live = new Set(observedActors.filter((actor) => !this.#departed.has(actor)));
      const next = nextRaidHost(this.#roster, live);
      if (next === undefined) {
        this.fail('roomEnded');
        return;
      }
      this.#host = next;
      if (this.host && this.#ticket)
        this.#client?.room?.setProperties({ [hostProperty]: this.self });
    }
    this.#callbacks.membership([...this.#departed], hostChanged);
  }
  #connectionLost() {
    if (this.#closed) return;
    if (this.#completed) {
      this.close();
      return;
    }
    this.#joined = false;
    if (this.#recovery) return;
    if (!this.#ticket || !this.#callbacks.resumeState) {
      this.fail('connectError');
      return;
    }
    const deadline = Date.now() + RAID_RESUME_WINDOW_MS;
    this.#ticket = { ...this.#ticket, expiresAt: deadline };
    this.#callbacks.ticket?.(this.#ticket);
    this.#recovery = {
      ticket: this.#ticket,
      deadline,
      batches: [],
      request: '',
      progressAt: -Infinity,
    };
    this.#callbacks.reconnecting?.();
    this.#scheduleRejoin();
  }
  #scheduleRejoin() {
    this.#resumeTimer = setTimeout(() => {
      const recovery = this.#recovery;
      if (this.#closed || !recovery) return;
      if (Date.now() >= recovery.deadline) {
        this.fail('resumeExpired');
        return;
      }
      if (this.#joined && this.#client?.isInRoom) {
        if (Date.now() - recovery.progressAt >= 4 * retryMs) this.#requestHistory();
      } else this.#connect();
      this.#scheduleRejoin();
    }, retryMs);
  }
  #recoveryHost() {
    const host = this.#client?.room?.customProperties[hostProperty];
    return typeof host === 'number' &&
      host !== this.self &&
      this.#roster.some((seat) => seat.actor === host)
      ? host
      : undefined;
  }
  #requestHistory() {
    const recovery = this.#recovery!;
    const host = this.#recoveryHost();
    if (host === undefined) return;
    recovery.batches = [];
    recovery.request = crypto.randomUUID();
    recovery.progressAt = Date.now();
    this.#client?.sendEvent(event.catchUp, JSON.stringify(recovery.request), {
      targetPlayers: [host],
    });
  }
  #sendHistory(actor: number, request: unknown) {
    if (
      !this.host ||
      actor === this.self ||
      typeof request !== 'string' ||
      request.length !== 36 ||
      !this.#roster.some((seat) => seat.actor === actor) ||
      this.#departed.has(actor)
    )
      return;
    const state = this.#callbacks.resumeState?.(actor);
    if (!state) return;
    const target = { targetPlayers: [actor] };
    let chunk: string[] = [];
    let chars = 0;
    const flush = () => {
      if (!chunk.length) return;
      this.#client?.sendEvent(
        event.history,
        '{"request":' + JSON.stringify(request) + ',"batches":[' + chunk.join(',') + ']}',
        target,
      );
      chunk = [];
      chars = 0;
    };
    for (const batch of state.batches) {
      const json = JSON.stringify(batch);
      if (chars + json.length > historyChunkChars) flush();
      chunk.push(json);
      chars += json.length + 1;
    }
    flush();
    const { tick, paused, seq, aimId } = state;
    this.#client?.sendEvent(
      event.caughtUp,
      JSON.stringify({
        request,
        tick,
        paused,
        seq,
        aimId,
        departed: [...this.#departed],
      }),
      target,
    );
  }
  #receiveHistory(code: number, sender: number, data: unknown) {
    const recovery = this.#recovery;
    if (
      !recovery ||
      !recovery.request ||
      sender !== this.#recoveryHost() ||
      !data ||
      typeof data !== 'object' ||
      !('request' in data) ||
      data.request !== recovery.request
    )
      return;
    if (code === event.history) {
      if (
        'batches' in data &&
        Array.isArray(data.batches) &&
        recovery.batches.length + data.batches.length <= ROUND_TICKS
      ) {
        recovery.batches.push(...data.batches);
        recovery.progressAt = Date.now();
      }
      return;
    }
    if (this.#pendingRound) return;
    const { tick, paused, seq, aimId, departed } = data as Partial<RaidResumeState>;
    if (
      typeof tick !== 'number' ||
      !Number.isInteger(tick) ||
      tick < 0 ||
      tick > ROUND_TICKS ||
      typeof seq !== 'number' ||
      !Number.isSafeInteger(seq) ||
      seq < 0 ||
      typeof aimId !== 'number' ||
      !Number.isSafeInteger(aimId) ||
      aimId < 0 ||
      typeof paused !== 'boolean' ||
      !Array.isArray(departed) ||
      !departed.every(
        (actor) =>
          actor !== sender &&
          actor !== this.self &&
          this.#roster.some((seat) => seat.actor === actor),
      )
    ) {
      this.fail('syncError');
      return;
    }
    this.#host = sender;
    this.#seq = Math.max(this.#seq, seq);
    this.#departed.clear();
    for (const actor of departed) this.#departed.add(actor);
    clearTimeout(this.#resumeTimer);
    this.#recovery = undefined;
    try {
      this.#ticket = {
        ...recovery.ticket,
        expiresAt: Date.now() + raidResumeLifetime - Math.floor((tick * 1000) / RAID_HZ),
      };
      this.#callbacks.ticket?.(this.#ticket);
      this.#callbacks.start(this.#roster, this.self, false, {
        batches: recovery.batches,
        tick,
        paused,
        departed,
        seq,
        aimId,
      });
    } catch {
      this.fail('syncError');
    }
  }
  order(action: RaidCommandName, payload?: unknown, aimId?: number, castInterruptions?: number) {
    if (this.#closed || this.#recovery || !this.#roster.length) return false;
    const data = { seq: ++this.#seq, action, payload, aimId, castInterruptions };
    if (this.host) this.#callbacks.intent(this.self, data);
    else
      this.#client?.sendEvent(event.intent, JSON.stringify(data), { targetPlayers: [this.#host] });
    return true;
  }
  frames(batch: RaidFrames) {
    if (this.host && !this.#closed && !this.#recovery)
      this.#client?.sendEvent(event.frames, JSON.stringify(batch));
  }
  setPaused(paused: boolean) {
    if (!this.canPause || !this.#client?.isInRoom) return false;
    this.#client?.sendEvent(event.pause, JSON.stringify(paused));
    return true;
  }
  complete() {
    this.#completed = true;
  }
  fail(reason: RoomError) {
    if (this.#closed) return;
    this.close();
    this.#callbacks.closed(reason);
  }
  close(suspend = false) {
    if (this.#closed) return;
    this.#closed = true;
    if (this.#pendingRound) this.#pendingRound.length = 0;
    this.#pendingRound = undefined;
    this.#clearPing();
    globalThis.document?.removeEventListener('visibilitychange', this.#clearPing);
    clearTimeout(this.#timer);
    clearTimeout(this.#draftTimer);
    clearTimeout(this.#resumeTimer);
    this.#session?.close(suspend && !!this.#ticket);
    this.#client = undefined;
  }
}
