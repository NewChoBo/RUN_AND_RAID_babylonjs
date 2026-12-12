#include "RaidStageLink.h"

#include "INetworkingWebSocket.h"
#include "IWebSocketNetworkingModule.h"
#include "IWebSocketServer.h"
#include "Modules/ModuleManager.h"
#include "WebSocketNetworkingDelegates.h"

FRaidStageLink::FRaidStageLink() = default;

FRaidStageLink::~FRaidStageLink() { Close(); }

bool FRaidStageLink::Listen(int32 Port)
{
    Close();
    IWebSocketNetworkingModule* Module = FModuleManager::LoadModulePtr<IWebSocketNetworkingModule>(TEXT("WebSocketNetworking"));
    if (!Module) return false;
    Server = Module->CreateServer();
    if (!Server) return false;
    FWebSocketClientConnectedCallBack OnConnected;
    OnConnected.BindRaw(this, &FRaidStageLink::Connected);
    // Only this machine: the page of a local game, never the network.
    if (!Server->Init(static_cast<uint32>(Port), OnConnected, TEXT("127.0.0.1")))
    {
        Server.Reset();
        return false;
    }
    return true;
}

void FRaidStageLink::Connected(INetworkingWebSocket* Socket)
{
    TSharedPtr<FPage> Page = MakeShared<FPage>();
    Page->Socket = Socket;
    // The page and its callbacks share one record; a closed socket is deleted after the tick.
    TWeakPtr<FPage> Weak = Page;
    FWebSocketPacketReceivedCallBack OnReceived;
    OnReceived.BindLambda([this, Weak](void* Data, int32 Size) {
        TSharedPtr<FPage> From = Weak.Pin();
        if (!From || Size <= 0) return;
        From->bSpoke = true;
        Received.emplace_back(static_cast<const char*>(Data), static_cast<std::size_t>(Size));
    });
    Socket->SetReceiveCallBack(OnReceived);
    FWebSocketInfoCallBack OnClosed;
    OnClosed.BindLambda([Weak]() {
        if (TSharedPtr<FPage> Gone = Weak.Pin()) Gone->bClosed = true;
    });
    Socket->SetSocketClosedCallBack(OnClosed);
    Socket->SetErrorCallBack(OnClosed);
    Pages.Add(Page);
    if (Greeting)
    {
        const std::string Hello = Greeting();
        Socket->Send(reinterpret_cast<const uint8*>(Hello.data()), static_cast<uint32>(Hello.size()), false);
    }
}

bool FRaidStageLink::Poll(std::vector<std::string>& Envelopes)
{
    if (!Server) return false;
    Server->Tick();
    for (std::string& Envelope : Received) Envelopes.push_back(MoveTemp(Envelope));
    Received.clear();
    bool bSpeakerLeft = false;
    for (int32 Index = Pages.Num() - 1; Index >= 0; --Index)
    {
        if (!Pages[Index]->bClosed) continue;
        bSpeakerLeft |= Pages[Index]->bSpoke;
        delete Pages[Index]->Socket;
        Pages.RemoveAt(Index);
    }
    if (!bSpeakerLeft) return false;
    for (const TSharedPtr<FPage>& Page : Pages)
        if (Page->bSpoke) return false;
    return true;
}

void FRaidStageLink::Send(const std::string& Envelope)
{
    for (const TSharedPtr<FPage>& Page : Pages)
        if (Page->bSpoke && !Page->bClosed)
            Page->Socket->Send(reinterpret_cast<const uint8*>(Envelope.data()), static_cast<uint32>(Envelope.size()), false);
}

void FRaidStageLink::Close()
{
    // The server closes its connections as it goes; then their sockets are ours to delete.
    Server.Reset();
    for (const TSharedPtr<FPage>& Page : Pages) delete Page->Socket;
    Pages.Reset();
    Received.clear();
}
