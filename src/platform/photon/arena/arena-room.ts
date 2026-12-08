import { isRealtimeError, type Player, type RealtimeClient } from '@photonengine/realtime-core';
import { PhotonSession } from '../photon-session.ts';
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
    const session = new PhotonSession();
    let client: RealtimeClient;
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
      if (!closed && live.size > 1 && client.isInRoom)
        client.sendEvent(
          event,
          JSON.stringify(data),
          target === undefined ? undefined : { targetPlayers: [target] },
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
      signal.removeEventListener('abort', abort);
      session.close();
      if (reason) {
        onEnd?.(reason);
        reject(new Error(reason));
      } else reject(new DOMException('Room closed', 'AbortError'));
    }
    const abort = () => end();
    signal.addEventListener('abort', abort, { once: true });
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
      client.room?.setOpen(false);
      send(events.roster, ids);
      seat(ids);
    }
    function record(actor: Player) {
      const chosen = actor.number === self ? hero : actor.customProperties.hero;
      if (actor.isInactive || !isOriginalHero(chosen) || live.get(actor.number) === chosen)
        return false;
      live.set(actor.number, chosen);
      return true;
    }
    function bind(peer: RealtimeClient, signal: AbortSignal) {
      client = peer;
      const options = { signal };
      client.on(
        'disconnected',
        ({ cause }) => {
          if (self || cause === 'maxCcuReached' || cause === 'disconnectByServerUserLimit')
            end(
              cause === 'maxCcuReached' || cause === 'disconnectByServerUserLimit'
                ? 'serviceFull'
                : 'connection',
            );
        },
        options,
      );
      client.on(
        'roomJoined',
        () => {
          clearTimeout(setupTimer);
          const room = client.room!;
          self = client.localPlayer.number;
          limits.seats = room.maxPlayers;
          if (!validCapacity(limits.seats) || (capacity !== undefined && limits.seats !== capacity))
            return end('connection');
          authority = room.masterClientNumber;
          if (!client.setPlayerProperties({ hero })) return end('connection');
          for (const actor of room.players) record(actor);
          lobby();
        },
        options,
      );
      function joined(actor?: Player) {
        if (!self || closed || actors.length || !actor) return;
        if (record(actor)) lobby();
      }
      client.on('playerJoined', ({ player }) => joined(player), options);
      client.on(
        'playerPropertiesChanged',
        ({ playerNumber }) => joined(client.room?.getPlayer(playerNumber)),
        options,
      );
      client.on(
        'playerLeft',
        ({ playerNumber: id }) => {
          if (closed || (!live.delete(id) && id !== authority)) return;
          ready.delete(id);
          inputs.get(id)?.release();
          if (id === authority) {
            const master = client.room?.masterClientNumber ?? 0;
            authority = master > 0 && master !== id ? master : Math.min(...live.keys());
            lastInput = '';
            if (host()) {
              for (const queue of inputs.values()) queue.release();
              if (started) startClock();
              else if (!actors.length) client.room?.setOpen(true);
            }
          }
          if (!actors.length) lobby();
          else {
            tryStart();
            changed?.();
          }
        },
        options,
      );
      client.onAnyEvent(({ code: kind, data: raw, senderNumber: sender }) => {
        if (closed || sender === self || !live.has(sender) || typeof raw !== 'string') return;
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
      }, options);
    }
    void session
      .open(
        appId,
        'arena-3-' + rules.mode + '-' + rules.version,
        crypto.randomUUID(),
        bind,
        (peer) =>
          capacity === undefined
            ? peer.joinRoom('arena-' + code)
            : peer.createRoom('arena-' + code, { maxPlayers: capacity, isVisible: false }),
      )
      .catch((error) =>
        end(
          isRealtimeError(error) && (error.code === 'maxCcuReached' || error.code === 'serverFull')
            ? 'serviceFull'
            : 'connection',
        ),
      );
  });
}
