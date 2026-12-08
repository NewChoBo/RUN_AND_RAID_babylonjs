import { createRealtimeClient, type RealtimeClient, type Room } from '@photonengine/realtime-core';

/** Owns one SDK client, including cancellation while its shared WASM module is loading. */
export class PhotonSession {
  readonly #life = new AbortController();
  #client?: RealtimeClient;

  async open(
    appId: string,
    userId: string,
    bind: (client: RealtimeClient, signal: AbortSignal) => void,
    enter: (client: RealtimeClient) => Promise<Room>,
  ) {
    const { signal } = this.#life;
    if (signal.aborted) return;
    try {
      const client = await createRealtimeClient({
        appId,
        // Keep the first live Core 6 pool. Room names and matchmaking lobbies carry the rules version.
        appVersion: 'core6-arena-3-team-deathmatch-1',
        regionSelection: 'select',
      });
      if (signal.aborted) {
        client.dispose();
        return;
      }
      this.#client = client;
      bind(client, signal);
      await Promise.all([
        client.connect({ auth: { userId } }),
        client.availableRegions().then(() => client.selectRegion('asia')),
      ]);
      if (!signal.aborted) await enter(client);
    } catch (error) {
      if (signal.aborted) return;
      this.close();
      throw error;
    }
  }

  close(suspend = false) {
    this.#life.abort();
    const client = this.#client;
    this.#client = undefined;
    if (!client) return;
    if (!client.isInRoom) {
      client.dispose();
      return;
    }
    // Let reliable final events and the leave operation reach the server before disposal.
    const timer = setTimeout(() => client.dispose(), 2000);
    const finish = () => {
      clearTimeout(timer);
      client.dispose();
    };
    void client.leaveRoom(suspend).then(finish, finish);
  }
}
