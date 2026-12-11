#pragma once

#include "CoreMinimal.h"

#include <string>

class FSocket;

namespace RaidStage
{
class LineReader;
}

/**
 * The host's end of the bridge on this machine: a TCP listener on 127.0.0.1 that takes one host at
 * a time and carries envelopes as lines of JSON, the format Unity's desktop host reads from its
 * window. It is polled on the game thread, so nothing here needs a lock.
 */
class RAIDSTAGE_API FRaidStageLink
{
public:
    ~FRaidStageLink();

    bool Listen(int32 Port);
    /** Accept a waiting host and move what it sent into `Lines`. */
    void Poll(RaidStage::LineReader& Lines);
    /** Send one envelope, followed by a line break. */
    void Send(const std::string& Envelope);
    bool HasHost() const { return Host != nullptr; }
    void Close();

private:
    FSocket* Listener = nullptr;
    FSocket* Host = nullptr;

    void Drop();
};
