import Photon from 'photon-realtime';
import { isOriginalHero, type HeroId } from '#game/heroes/hero-id.ts';
import {
  idleFieldInput,
  type ArenaRoomRules,
  type ArenaSession,
} from '#game/third-person/arena-session.ts';
import {
  ArenaInputQueue,
  readArenaInput,
  readArenaBatch,
  type ArenaFrame,
} from '#game/third-person/arena-commands.ts';
import type { FieldInput } from '#game/session/field-session.ts';

const Client = Photon.LoadBalancing.LoadBalancingClient;
const events = { hello: 1, roster: 2, ready: 3, go: 4, input: 5, frames: 6, release: 7 } as const;
type Heroes = readonly [HeroId, HeroId];
export type ArenaRoomFailure = 'connection' | 'partnerLeft' | 'sync';
export interface ArenaConnection {
  readonly heroes: Heroes;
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
  host: boolean,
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
      'hero-tps-' + rules.mode + '-' + rules.version,
    );
    const slot = host ? 0 : 1;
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
    const inputs = new ArenaInputQueue();
    let batch: ArenaFrame[] = [];
    const setupTimer = setTimeout(() => end('connection'), 30000);
    const connected = () => !closed && client.isJoinedToRoom();
    function send(event: number, data: unknown) {
      if (connected() && peer)
        client.raiseEvent(event, JSON.stringify(data), { targetActors: [peer] });
    }
    function end(reason?: ArenaRoomFailure) {
      if (closed) return;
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
      const local = readArenaInput(sample()) ?? idleFieldInput();
      if (releasing) {
        local.jump = 'release';
        releasing = false;
      }
      if (host) {
        const frame: ArenaFrame = [local, inputs.take(game.match.tick)];
        game.step(frame);
        batch.push(frame);
        if (batch.length >= 3 || game.match.result) flush();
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
    function begin() {
      if (started || !ready || closed) return;
      started = true;
      if (host) send(events.go, null);
      const period = 1000 / rules.tickRate;
      const startTime = performance.now();
      timer = setInterval(() => {
        if (!host) return beat();
        const target = Math.floor((performance.now() - startTime) / period);
        const steps = Math.min(target - game!.match.tick, rules.tickRate);
        for (let i = 0; i < steps && !game!.match.result; i++) beat();
        if (game!.match.result) clearInterval(timer);
      }, period);
      changed?.();
    }
    function seat(heroes: Heroes) {
      resolve({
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
            if (peerReady) begin();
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
        if (host) client.createRoom('arena-' + code, { maxPlayers: 2, isVisible: false });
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
    client.onActorLeave = (actor) => {
      if (actor.actorNr === peer) end('partnerLeft');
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
        !ready &&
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
        const frames = readArenaBatch(data, game.match.tick);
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
