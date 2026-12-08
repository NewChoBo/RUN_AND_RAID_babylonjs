declare module 'photon-realtime' {
  interface Actor {
    actorNr: number;
    name?: string;
    suspended?: boolean;
    getCustomProperty(name: string): unknown;
    setCustomProperty(name: string, value: unknown): void;
  }
  class Client {
    constructor(protocol: number, appId: string, version: string);
    static State: { JoinedLobby: number; Joined: number; Disconnected: number; Error: number };
    onStateChange: (state: number) => void;
    onError: (code: number, message: string) => void;
    onOperationResponse: (code: number, message: string, operation: number) => void;
    onJoinRoom: () => void;
    onActorJoin: (actor: Actor) => void;
    onActorLeave: (actor: Actor, cleanup?: boolean) => void;
    onActorSuspend: (actor: Actor) => void;
    onEvent: (code: number, data: unknown, sender: number) => void;
    connectToRegionMaster(region: string): boolean;
    reconnectAndRejoin(): boolean;
    state(): number;
    setUserId(userId: string): void;
    disconnect(): void;
    leaveRoom(): void;
    suspendRoom(): void;
    isJoinedToRoom(): boolean;
    myRoomActorsArray(): Actor[];
    myRoomMasterActorNr(): number;
    myActor(): Actor;
    myRoom(): {
      name: string;
      maxPlayers: number;
      setIsOpen(open: boolean): void;
      setPlayerTTL(ms: number): void;
      setCustomProperty(name: string, value: unknown): void;
      getCustomProperty(name: string): unknown;
    };
    createRoom(name: string, options: { maxPlayers: number; isVisible: boolean }): void;
    joinRoom(
      name: string,
      options?: { rejoin?: boolean; createIfNotExists?: boolean },
      create?: { maxPlayers: number; isVisible: boolean },
    ): boolean;
    joinRandomOrCreateRoom(
      options: { expectedMaxPlayers: number },
      name: string,
      create: { maxPlayers: number; isVisible: boolean },
    ): boolean;
    raiseEvent(code: number, data: string, options?: { targetActors: number[] }): void;
    setLogLevel(level: number): void;
  }
  const Photon: {
    ConnectionProtocol: { Wss: number };
    PhotonPeer: { setWebSocketImpl(impl: typeof WebSocket): void };
    LoadBalancing: {
      LoadBalancingClient: typeof Client;
      Constants: {
        ErrorCode: {
          MaxCcuReached: number;
          GameDoesNotExist: number;
          JoinFailedWithRejoinerNotFound: number;
        };
        OperationCode: { JoinRandomGame: number; JoinGame: number; CreateGame: number };
      };
    };
  };
  export default Photon;
}
