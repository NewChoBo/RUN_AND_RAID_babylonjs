#pragma once

#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"

#include "RaidHostGameMode.generated.h"

class ARaidStageActor;

/**
 * Puts one RaidStage actor in the level and looks through its camera. Command-line switches make a
 * play session check itself without the editor's UI:
 *   -RaidReplay=<session.jsonl>  draw recorded envelopes instead of waiting for a host
 *   -RaidPort=<port>             the port a host connects to
 *   -RaidShots=<folder>          save screenshots there, then quit
 *   -RaidShotEvery=<seconds>     time between screenshots (0.5)
 *   -RaidShotCount=<count>       screenshots before quitting (8)
 */
UCLASS()
class ARaidHostGameMode : public AGameModeBase
{
    GENERATED_BODY()

public:
    ARaidHostGameMode();

    virtual void StartPlay() override;
    virtual void Tick(float DeltaSeconds) override;

private:
    UPROPERTY()
    TObjectPtr<ARaidStageActor> Stage;

    FString ShotFolder;
    float ShotEvery = 0.5f;
    int32 ShotCount = 8;
    int32 ShotsTaken = 0;
    float Clock = 0.f;
};