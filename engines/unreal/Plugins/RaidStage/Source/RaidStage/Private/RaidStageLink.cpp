#include "RaidStageLink.h"

#include "Sockets.h"
#include "SocketSubsystem.h"
#include "StageCore.h"

FRaidStageLink::~FRaidStageLink() { Close(); }

bool FRaidStageLink::Listen(int32 Port)
{
    Close();
    ISocketSubsystem* Subsystem = ISocketSubsystem::Get(PLATFORM_SOCKETSUBSYSTEM);
    if (!Subsystem) return false;
    TSharedRef<FInternetAddr> Address = Subsystem->CreateInternetAddr();
    bool bValid = false;
    Address->SetIp(TEXT("127.0.0.1"), bValid);
    Address->SetPort(Port);
    Listener = Subsystem->CreateSocket(NAME_Stream, TEXT("RaidStage listener"), false);
    if (!Listener) return false;
    Listener->SetReuseAddr(true);
    Listener->SetNonBlocking(true);
    if (!bValid || !Listener->Bind(*Address) || !Listener->Listen(1))
    {
        Close();
        return false;
    }
    return true;
}

void FRaidStageLink::Poll(RaidStage::LineReader& Lines)
{
    if (!Listener) return;
    bool bWaiting = false;
    if (!Host && Listener->HasPendingConnection(bWaiting) && bWaiting)
    {
        Host = Listener->Accept(TEXT("RaidStage host"));
        if (Host) Host->SetNonBlocking(true);
    }
    if (!Host) return;
    uint8 Buffer[64 * 1024];
    for (;;)
    {
        int32 Read = 0;
        if (!Host->Recv(Buffer, sizeof(Buffer), Read))
        {
            // A non-blocking socket with nothing to read says so through its error code.
            const ESocketErrors Error = ISocketSubsystem::Get(PLATFORM_SOCKETSUBSYSTEM)->GetLastErrorCode();
            if (Error != SE_EWOULDBLOCK && Error != SE_NO_ERROR) Drop();
            return;
        }
        if (Read <= 0)
        {
            // A read of nothing from a readable socket is the host hanging up.
            if (Host->GetConnectionState() != SCS_Connected) Drop();
            return;
        }
        Lines.Append(reinterpret_cast<const char*>(Buffer), static_cast<std::size_t>(Read));
    }
}

void FRaidStageLink::Send(const std::string& Envelope)
{
    if (!Host) return;
    std::string Line = Envelope;
    Line += '\n';
    int32 Offset = 0;
    const int32 Size = static_cast<int32>(Line.size());
    while (Offset < Size)
    {
        int32 Sent = 0;
        if (!Host->Send(reinterpret_cast<const uint8*>(Line.data()) + Offset, Size - Offset, Sent))
        {
            Drop();
            return;
        }
        Offset += Sent;
    }
}

void FRaidStageLink::Drop()
{
    if (!Host) return;
    Host->Close();
    ISocketSubsystem::Get(PLATFORM_SOCKETSUBSYSTEM)->DestroySocket(Host);
    Host = nullptr;
}

void FRaidStageLink::Close()
{
    Drop();
    if (!Listener) return;
    Listener->Close();
    ISocketSubsystem::Get(PLATFORM_SOCKETSUBSYSTEM)->DestroySocket(Listener);
    Listener = nullptr;
}
