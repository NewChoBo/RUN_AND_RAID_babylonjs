import Photon from 'photon-realtime';
import { isOriginalHero, type HeroId } from '#game/heroes/hero-id.ts';
import {
  idleFieldInput,
  type ArenaRoomRules,
  type ArenaSession,
} from '#game/arena/arena-session.ts';
import {
  ArenaInputQueue,
  readArenaInput,
  readArenaBatch,
  writeArenaBatch,
  type ArenaFrame,
} from '#game/arena/arena-commands.ts';
import type { FieldInput } from '#game/session/field-session.ts';

const Client = Photon.LoadBalancing.LoadBalancingClient;
const events = { roster: 2, ready: 3, go: 4, input: 5, frames: 6, release: 7 } as const;
const validCapacity = (n: number) => Number.isSafeInteger(n) && n >= 2 && n <= 255;
export type ArenaRoomFailure = 'connection' | 'sync' | 'serviceFull';
export interface ArenaConnection {
  readonly heroes: readonly HeroId[];
  readonly host: boolean;
  readonly promoted: boolean;
  readonly online: number;
  readonly started: boolean;
  readonly slot: number;
  play(
    game: ArenaSession,
    sample: () => FieldInput,
    changed: () => void,
    ended: (reason: ArenaRoomFailure) => void,
  ): void;
  release(): void;
}

/** A capacity creates a room. Guests discover its capacity and their slot from Photon. */
export function joinArenaRoom(
  appId: string,
  rules: ArenaRoomRules,
  code: string,
  capacity: number | undefined,
  hero: HeroId,
  signal: AbortSignal,
  waiting: (joined: number, total: number) => void,
): Promise<ArenaConnection> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    if (capacity !== undefined && !validCapacity(capacity))
      throw new RangeError('Invalid Photon room capacity');
    Photon.PhotonPeer.setWebSocketImpl(WebSocket);
    const client = new Client(
      Photon.ConnectionProtocol.Wss,
      appId,
      'arena-3-' + rules.mode + '-' + rules.version,
    );
    let self = 0,
      authority = 0,
      originalAuthority = 0;
    const live = new Map<number, HeroId>();
    const ready = new Set<number>();
    let actors: readonly number[] = [];
    let slot = -1;
    const limits = { seats: 0, targetLimit: 64 };
    const inputs = new Map<number, ArenaInputQueue>();
    let started = false,
      closed = false;
    let failure: ArenaRoomFailure | undefined;
    let onEnd: ((why: ArenaRoomFailure) => void) | undefined;
    let game: ArenaSession | undefined,
      sample: (() => FieldInput) | undefined,
      changed: (() => void) | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let seq = 0,
      sampled = 0,
      lastInput = '',
      releasing = false;
    let batch: ArenaFrame[] = [];
    const setupTimer = setTimeout(() => end('connection'), 30000);
    const host = () => self !== 0 && authority === self;
    function send(event: number, data: unknown, target?: number) {
      if (!closed && live.size > 1 && client.isJoinedToRoom())
        client.raiseEvent(
          event,
          JSON.stringify(data),
          target === undefined ? undefined : { targetActors: [target] },
        );
    }
    function flush() {
      if (!batch.length || !game) return;
      send(events.frames, writeArenaBatch(game.match.tick - batch.length + 1, batch));
      batch = [];
    }
    function end(reason?: ArenaRoomFailure) {
      if (closed) return;
      if (!reason && host() && started) flush();
      closed = true;
      failure = reason;
      clearTimeout(setupTimer);
      clearInterval(timer);
      client.disconnect();
      if (reason) {
        onEnd?.(reason);
        reject(new Error(reason));
      } else reject(new DOMException('Room closed', 'AbortError'));
    }
    signal.addEventListener('abort', () => end(), { once: true });
    function beat() {
      if (!game || !sample || closed || game.match.result) return;
      const local = readArenaInput(sample(), limits) ?? idleFieldInput();
      if (releasing) {
        local.jump = 'release';
        releasing = false;
      }
      if (host()) {
        const frame = actors.map((id) =>
          id === self ? local : inputs.get(id)!.take(game!.match.tick),
        );
        game.step(frame);
        if (live.size > 1) {
          batch.push(frame);
          if (batch.length >= 3 || game.match.result) flush();
        }
        changed?.();
      } else {
        const text = JSON.stringify(local);
        if (
          text !== lastInput ||
          local.directBasic ||
          local.skill ||
          local.jump ||
          ++sampled >= 6
        ) {
          send(events.input, { seq: ++seq, input: local }, authority);
          lastInput = text;
          sampled = 0;
        }
      }
    }
    function startClock() {
      clearInterval(timer);
      if (!game || game.match.result) return;
      const match = game.match;
      const period = 1000 / rules.tickRate;
      const start = performance.now() - match.tick * period;
      timer = setInterval(() => {
        if (match.result) {
          clearInterval(timer);
          return;
        }
        if (!host()) return beat();
        const ticks = Math.min(
          Math.floor((performance.now() - start) / period) - match.tick,
          rules.tickRate,
        );
        for (let i = 0; i < ticks && !match.result; i++) beat();
      }, period);
    }
    function begin() {
      if (started || !game || closed) return;
      started = true;
      startClock();
      changed?.();
    }
    function tryStart() {
      if (!started && host() && game && [...live.keys()].every((id) => ready.has(id))) {
        send(events.go, null);
        begin();
      }
    }
    function seat(ids: readonly number[]) {
      actors = ids;
      slot = actors.indexOf(self);
      originalAuthority = authority;
      const heroes = actors.map((id) => live.get(id)!);
      for (const id of actors) inputs.set(id, new ArenaInputQueue(limits));
      resolve({
        heroes,
        slot,
        get host() {
          return host();
        },
        get promoted() {
          return host() && self !== originalAuthority;
        },
        get online() {
          return live.size;
        },
        get started() {
          return started;
        },
        play(match, take, onChange, lost) {
          if (failure) {
            lost(failure);
            return;
          }
          if (closed || game) return;
          game = match;
          sample = take;
          changed = onChange;
          onEnd = lost;
          ready.add(self);
          send(events.ready, null);
          tryStart();
        },
        release() {
          releasing = true;
          if (!host()) send(events.release, null, authority);
        },
      });
    }
    function lobby() {
      if (actors.length || !self || closed) return;
      waiting(live.size, limits.seats);
      if (!host() || live.size !== limits.seats) return;
      const ids = [...live.keys()].sort((a, b) => a - b);
      client.myRoom().setIsOpen(false);
      send(events.roster, ids);
      seat(ids);
    }
    function record(actor: ReturnType<typeof client.myActor>) {
      const chosen = actor.actorNr === self ? hero : actor.getCustomProperty('hero');
      if (!actor.suspended && isOriginalHero(chosen)) live.set(actor.actorNr, chosen);
    }
    client.setLogLevel(0);
    client.setUserId(crypto.randomUUID());
    client.myActor().setCustomProperty('hero', hero);
    client.onStateChange = (state) => {
      if (closed) return;
      if (state === Client.State.JoinedLobby) {
        if (capacity !== undefined)
          client.createRoom('arena-' + code, { maxPlayers: capacity, isVisible: false });
        else client.joinRoom('arena-' + code);
      } else if (state === Client.State.Disconnected || state === Client.State.Error)
        queueMicrotask(() => end('connection'));
    };
    const ccuCode = Photon.LoadBalancing.Constants.ErrorCode.MaxCcuReached;
    client.onError = (_code, message) =>
      end(message?.includes(String(ccuCode)) ? 'serviceFull' : 'connection');
    client.onOperationResponse = (error) => {
      if (error) end(error === ccuCode ? 'serviceFull' : 'connection');
    };
    client.onJoinRoom = () => {
      if (closed) return;
      clearTimeout(setupTimer);
      self = client.myActor().actorNr;
      limits.seats = client.myRoom().maxPlayers;
      if (!validCapacity(limits.seats) || (capacity !== undefined && limits.seats !== capacity))
        return end('connection');
      authority = client.myRoomMasterActorNr();
      for (const actor of client.myRoomActorsArray()) record(actor);
      lobby();
    };
    client.onActorJoin = (actor) => {
      if (!self || closed || actors.length) return;
      record(actor);
      lobby();
    };
    client.onActorLeave = (actor, cleanup) => {
      const id = actor.actorNr;
      if (closed || cleanup || !live.delete(id)) return;
      ready.delete(id);
      inputs.get(id)?.release();
      if (id === authority) {
        const master = client.myRoomMasterActorNr();
        authority = live.has(master) ? master : Math.min(...live.keys());
        lastInput = '';
        if (host()) {
          // Everyone has received the same ordered broadcasts before the leave notification.
          for (const queue of inputs.values()) queue.release();
          if (started) startClock();
          else if (!actors.length) client.myRoom().setIsOpen(true);
        }
      }
      if (!actors.length) lobby();
      else {
        tryStart();
        changed?.();
      }
    };
    client.onActorSuspend = client.onActorLeave;
    client.onEvent = (kind, raw, sender) => {
      if (closed || sender === self || !live.has(sender) || typeof raw !== 'string') return;
      // Full combat commands can be much larger than idle frames. Bound payloads by the roster.
      const maxLength = kind === events.frames ? 128 + limits.seats * 6 * 512 : 2048;
      if (raw.length > maxLength) return;
      let data;
      try {
        data = JSON.parse(raw);
      } catch {
        return;
      }
      if (kind === events.roster && !actors.length && sender === authority) {
        if (
          !Array.isArray(data) ||
          data.length !== limits.seats ||
          !data.includes(self) ||
          !data.every((id, i) => live.has(id) && (i === 0 || id > data[i - 1]))
        )
          return end('sync');
        seat(data);
        return;
      }
      if (!actors.length) return;
      if (kind === events.ready) {
        ready.add(sender);
        tryStart();
        return;
      }
      if (kind === events.go && sender === authority) {
        begin();
        return;
      }
      if (!started || !game || game.match.result) return;
      if (kind === events.input && host() && data && typeof data === 'object')
        inputs.get(sender)?.accept(data.seq, data.input, game.match.tick);
      if (kind === events.release && host()) inputs.get(sender)?.release();
      if (kind === events.frames && sender === authority) {
        const frames = readArenaBatch(data, game.match.tick, limits);
        if (!frames) return end('sync');
        for (const frame of frames) game.step(frame);
        changed?.();
      }
    };
    if (!client.connectToRegionMaster('asia')) end('connection');
  });
}
