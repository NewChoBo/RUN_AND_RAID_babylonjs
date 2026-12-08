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
  type ArenaFrame,
} from '#game/arena/arena-commands.ts';
import type { FieldInput } from '#game/session/field-session.ts';

const Client = Photon.LoadBalancing.LoadBalancingClient;
const events = { hello: 1, roster: 2, ready: 3, go: 4, input: 5, frames: 6, release: 7 } as const;
// The published duel protocol keeps its two slots and original world-coordinate envelope.
const duelLimits = { seats: 2, targetLimit: 64 };
type Heroes = readonly [HeroId, HeroId];
export type ArenaRoomFailure = 'connection' | 'partnerLeft' | 'sync';
export interface ArenaConnection {
  readonly heroes: Heroes;
  readonly host: boolean;
  readonly peerPresent: boolean;
  readonly slot: 0 | 1;
  play(
    game: ArenaSession,
    sample: () => FieldInput,
    changed: () => void,
    ended: (reason: ArenaRoomFailure) => void,
  ): void;
  release(): void;
}
/** The Photon master owns the match clock; both seats apply its accepted tick batches. */
export function joinArenaRoom(
  appId: string,
  rules: ArenaRoomRules,
  code: string,
  creating: boolean,
  hero: HeroId,
  signal: AbortSignal,
  waiting: () => void,
): Promise<ArenaConnection> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    Photon.PhotonPeer.setWebSocketImpl(WebSocket);
    const client = new Client(
      Photon.ConnectionProtocol.Wss,
      appId,
      'hero-tps-2-' + rules.mode + '-' + rules.version,
    );
    const slot = creating ? 0 : 1;
    let host = creating;
    let seated = false;
    let peer = 0,
      ready = false,
      peerReady = false,
      started = false,
      closed = false;
    let failure: ArenaRoomFailure | undefined;
    let onEnd: ((reason: ArenaRoomFailure) => void) | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let game: ArenaSession | undefined;
    let sample: (() => FieldInput) | undefined, changed: (() => void) | undefined;
    let seq = 0,
      sampled = 0,
      lastInput = '',
      releasing = false;
    const inputs = new ArenaInputQueue(duelLimits);
    let batch: ArenaFrame[] = [];
    const setupTimer = setTimeout(() => end('connection'), 30000);
    const connected = () => !closed && client.isJoinedToRoom();
    function send(event: number, data: unknown) {
      if (connected() && peer)
        client.raiseEvent(event, JSON.stringify(data), { targetActors: [peer] });
    }
    function end(reason?: ArenaRoomFailure) {
      if (closed) return;
      if (!reason && host && started) flush();
      closed = true;
      failure = reason;
      clearInterval(timer);
      clearTimeout(setupTimer);
      client.disconnect();
      if (reason) {
        onEnd?.(reason);
        reject(new Error(reason));
      } else reject(new DOMException('Room closed', 'AbortError'));
    }
    signal.addEventListener('abort', () => end(), { once: true });
    function flush() {
      if (!batch.length || !game) return;
      send(events.frames, { first: game.match.tick - batch.length + 1, frames: batch });
      batch = [];
    }
    function beat() {
      if (!game || !sample || !started || closed) return;
      if (game.match.result) {
        clearInterval(timer);
        return;
      }
      const local = readArenaInput(sample(), duelLimits) ?? idleFieldInput();
      if (releasing) {
        local.jump = 'release';
        releasing = false;
      }
      if (host) {
        const remote = inputs.take(game.match.tick);
        const frame: ArenaFrame = slot === 0 ? [local, remote] : [remote, local];
        game.step(frame);
        if (peer) {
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
          send(events.input, { seq: ++seq, input: local });
          lastInput = text;
          sampled = 0;
        }
      }
    }
    function startClock() {
      clearInterval(timer);
      if (!game || game.match.result) return;
      // A successor already has every confirmed tick. Continue from this replica's clock.
      const match = game.match;
      const period = 1000 / rules.tickRate;
      const startTime = performance.now() - match.tick * period;
      timer = setInterval(() => {
        if (!host) return beat();
        const target = Math.floor((performance.now() - startTime) / period);
        const steps = Math.min(target - match.tick, rules.tickRate);
        for (let i = 0; i < steps && !match.result; i++) beat();
        if (match.result) clearInterval(timer);
      }, period);
    }
    function begin() {
      if (started || !ready || closed) return;
      started = true;
      if (host) send(events.go, null);
      startClock();
      changed?.();
    }
    function seat(heroes: Heroes) {
      seated = true;
      resolve({
        get host() {
          return host;
        },
        get peerPresent() {
          return peer !== 0;
        },
        heroes,
        slot,
        play(match, take, onChange, lost) {
          if (failure) {
            lost(failure);
            return;
          }
          if (closed || ready) return;
          game = match;
          sample = take;
          changed = onChange;
          onEnd = lost;
          ready = true;
          if (host) {
            if (peerReady || !peer) begin();
          } else send(events.ready, null);
        },
        release() {
          releasing = true;
          if (!host) send(events.release, null);
        },
      });
    }
    client.setLogLevel(0);
    client.setUserId(crypto.randomUUID());
    client.onStateChange = (state) => {
      if (closed) return;
      if (state === Client.State.JoinedLobby) {
        if (host)
          client.createRoom('arena-' + code, { maxPlayers: duelLimits.seats, isVisible: false });
        else client.joinRoom('arena-' + code);
      } else if (state === Client.State.Error || state === Client.State.Disconnected)
        end('connection');
    };
    client.onError = () => end('connection');
    client.onOperationResponse = (error) => {
      if (error) end('connection');
    };
    client.onJoinRoom = () => {
      if (closed) return;
      clearTimeout(setupTimer);
      if (host) waiting();
      else {
        peer = client.myRoomMasterActorNr();
        if (peer === client.myActor().actorNr) {
          end('connection');
          return;
        }
        send(events.hello, hero);
      }
    };
    client.onActorLeave = (actor, cleanup) => {
      if (closed || cleanup || actor.actorNr !== peer) return;
      if (!seated) {
        end('partnerLeft');
        return;
      }
      // The roster stays fixed. In a two-seat room the remaining participant is the successor.
      peer = 0;
      inputs.release();
      batch = [];
      const promoted = !host;
      host = true;
      if (!started) begin();
      else if (promoted) startClock();
      changed?.();
    };
    client.onActorSuspend = client.onActorLeave;
    client.onEvent = (kind, raw, sender) => {
      if (
        closed ||
        typeof raw !== 'string' ||
        raw.length > 8192 ||
        sender === client.myActor().actorNr
      )
        return;
      let data;
      try {
        data = JSON.parse(raw);
      } catch {
        return;
      }
      if (
        kind === events.hello &&
        host &&
        !seated &&
        !peer &&
        isOriginalHero(data) &&
        client.myRoomActorsArray().some((a) => a.actorNr === sender)
      ) {
        peer = sender;
        client.myRoom().setIsOpen(false);
        const heroes: Heroes = [hero, data];
        send(events.roster, heroes);
        seat(heroes);
        return;
      }
      if (!peer || sender !== peer) return;
      if (
        kind === events.roster &&
        !host &&
        !seated &&
        Array.isArray(data) &&
        data.length === 2 &&
        isOriginalHero(data[0]) &&
        data[1] === hero
      ) {
        seat([data[0], hero]);
        return;
      }
      if (kind === events.ready && host) {
        peerReady = true;
        if (ready) begin();
        return;
      }
      if (kind === events.go && !host) {
        begin();
        return;
      }
      if (!game || !started || game.match.result) return;
      if (kind === events.input && host && data && typeof data === 'object')
        inputs.accept(data.seq, data.input, game.match.tick);
      if (kind === events.release && host) inputs.release();
      if (kind === events.frames && !host) {
        const frames = readArenaBatch(data, game.match.tick, duelLimits);
        if (!frames) {
          end('sync');
          return;
        }
        for (const frame of frames) game.step(frame);
        changed?.();
      }
    };
    if (!client.connectToRegionMaster('asia')) end('connection');
  });
}
