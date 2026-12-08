import type { RealtimeClient } from '@photonengine/realtime-core';
import { raidChatText } from '#game/raid/session/raid-chat.ts';
import { PhotonSession } from './photon-session.ts';

const roomName = 'run-and-raid-global-chat';
const chatEvent = 1;

export function connectLobbyChat(
  appId: string,
  callbacks: {
    online(count: number): void;
    message(actor: number, text: string, own: boolean): void;
    failed(): void;
  },
) {
  const session = new PhotonSession();
  let peer: RealtimeClient | undefined;
  let closed = false;
  const timeout = setTimeout(fail, 12_000);
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(timeout);
    peer = undefined;
    session.close();
  }
  function fail() {
    if (closed) return;
    close();
    callbacks.failed();
  }
  void session
    .open(
      appId,
      'run-and-raid-chat-1',
      crypto.randomUUID(),
      (client, signal) => {
        peer = client;
        const count = () => {
          if (client.room) callbacks.online(client.room.playerCount);
        };
        client.on(
          'roomJoined',
          () => {
            clearTimeout(timeout);
            count();
          },
          { signal },
        );
        client.on('playerJoined', count, { signal });
        client.on('playerLeft', count, { signal });
        client.on('disconnected', fail, { signal });
        client.onEvent(
          chatEvent,
          ({ senderNumber, data }) => {
            const text = raidChatText(data);
            if (text && client.isInRoom && senderNumber > 0)
              callbacks.message(senderNumber, text, false);
          },
          { signal },
        );
      },
      (client) => client.joinOrCreateRoom(roomName, { isVisible: false }),
    )
    .catch(fail);

  return {
    close,
    send(value: string) {
      const text = raidChatText(value);
      if (!text || !peer?.isInRoom || !peer.sendEvent(chatEvent, text)) return false;
      callbacks.message(peer.localPlayer.number, text, true);
      return true;
    },
  };
}
