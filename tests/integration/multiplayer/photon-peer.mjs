import { PhotonSession } from '../../../src/platform/photon/photon-session.ts';

// Drive SDK events in server order without starting the WebAssembly service pump.
export function mockPhoton(t, receive) {
  const peers = new WeakMap();
  t.mock.method(PhotonSession.prototype, 'open', function (_id, _version, _user, bind, enter) {
    const handlers = new Map();
    const life = new AbortController();
    const peer = {
      room: { players: [], masterClientNumber: 1, setOpen() {}, customProperties: {} },
      localPlayer: { number: 0 },
      isInRoom: true,
      on(name, handler) {
        handlers.set(name, handler);
      },
      onAnyEvent(handler) {
        handlers.set('packet', handler);
      },
      emit(name, data) {
        if (!life.signal.aborted) handlers.get(name)?.(data);
      },
      packet(code, data, senderNumber) {
        this.emit('packet', { code, data, senderNumber });
      },
      setPlayerProperties() {
        return true;
      },
      sendEvent: t.mock.fn(),
      close: t.mock.fn(() => life.abort()),
      enter: () => enter(peer),
    };
    peers.set(this, peer);
    bind(peer, life.signal);
    receive(peer);
    return Promise.resolve();
  });
  t.mock.method(PhotonSession.prototype, 'close', function () {
    peers.get(this)?.close();
  });
}
