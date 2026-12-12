#pragma once

#include "CoreMinimal.h"

#include <string>
#include <vector>

class INetworkingWebSocket;
class IWebSocketServer;

/**
 * The host's end of the bridge on this machine: a WebSocket server on 127.0.0.1, from the engine's
 * WebSocketNetworking plugin, so the game's page connects to it directly. Each message is one
 * envelope, the JSON Unity's desktop host carries. A page that connects is greeted at once with a
 * `hello` outside any session, which is how it learns whether the engine is here and what it
 * draws; replies go to every page that has spoken. It is ticked on the game thread, so nothing
 * here needs a lock.
 */
class RAIDSTAGE_API FRaidStageLink
{
public:
    // Out of line: only the source file knows the server's whole type, which the members destroy.
    FRaidStageLink();
    ~FRaidStageLink();
    FRaidStageLink(const FRaidStageLink&) = delete;
    FRaidStageLink& operator=(const FRaidStageLink&) = delete;

    bool Listen(int32 Port);
    /** What a page is sent as it connects. */
    void SetGreeting(TFunction<std::string()> InGreeting) { Greeting = MoveTemp(InGreeting); }
    /**
     * Serve the connections and move the envelopes the pages sent into `Envelopes`, oldest first.
     * True when the last page that had spoken has gone.
     */
    bool Poll(std::vector<std::string>& Envelopes);
    /** Send one envelope to every page that has spoken. */
    void Send(const std::string& Envelope);
    void Close();

private:
    struct FPage
    {
        INetworkingWebSocket* Socket = nullptr;
        bool bSpoke = false;
        bool bClosed = false;
    };

    TUniquePtr<IWebSocketServer> Server;
    TArray<TSharedPtr<FPage>> Pages;
    std::vector<std::string> Received;
    TFunction<std::string()> Greeting;

    void Connected(INetworkingWebSocket* Socket);
};
