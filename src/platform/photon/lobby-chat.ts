import Photon from 'photon-realtime';
import { raidChatText } from '#game/raid/session/raid-chat.ts';

const Client = Photon.LoadBalancing.LoadBalancingClient;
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
  Photon.PhotonPeer.setWebSocketImpl(WebSocket);
  // Keep this room independent of the rolling match protocol and the matchmaking pool.
  const client = new Client(Photon.ConnectionProtocol.Wss, appId, 'run-and-raid-chat-1');
  client.setLogLevel(0);
  client.setUserId(crypto.randomUUID());

  let closed = false;
  const timeout = window.setTimeout(fail, 12_000);
  function close() {
    if (closed) return;
    closed = true;
    window.clearTimeout(timeout);
    client.disconnect();
  }
  function fail() {
    if (closed) return;
    close();
    callbacks.failed();
  }
  function updateCount() {
    if (!closed && client.isJoinedToRoom()) callbacks.online(client.myRoomActorsArray().length);
  }

  client.onStateChange = (state) => {
    if (closed) return;
    if (state === Client.State.JoinedLobby) {
      if (
        !client.joinRoom(roomName, { createIfNotExists: true }, { maxPlayers: 0, isVisible: false })
      )
        fail();
    } else if (state === Client.State.Disconnected || state === Client.State.Error) fail();
  };
  client.onError = fail;
  client.onOperationResponse = (code, _message, operation) => {
    const { JoinGame, CreateGame } = Photon.LoadBalancing.Constants.OperationCode;
    if (code && (operation === JoinGame || operation === CreateGame)) fail();
  };
  client.onJoinRoom = () => {
    window.clearTimeout(timeout);
    updateCount();
  };
  client.onActorJoin = () => queueMicrotask(updateCount);
  client.onActorLeave = () => queueMicrotask(updateCount);
  client.onEvent = (code, data, sender) => {
    if (closed || code !== chatEvent || !client.isJoinedToRoom()) return;
    const text = raidChatText(data);
    if (text && Number.isSafeInteger(sender) && sender > 0) callbacks.message(sender, text, false);
  };

  if (!client.connectToRegionMaster('asia')) queueMicrotask(fail);
  return {
    close,
    send(value: string) {
      const text = raidChatText(value);
      if (!text || closed || !client.isJoinedToRoom()) return false;
      client.raiseEvent(chatEvent, text);
      callbacks.message(client.myActor().actorNr, text, true);
      return true;
    },
  };
}
