#include "RaidHostGameMode.h"

#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "HAL/PlatformMisc.h"
#include "Misc/CommandLine.h"
#include "Misc/Parse.h"
#include "Misc/Paths.h"
#include "RaidStageActor.h"
#include "UnrealClient.h"

ARaidHostGameMode::ARaidHostGameMode()
{
    PrimaryActorTick.bCanEverTick = true;
    DefaultPawnClass = nullptr;
}

void ARaidHostGameMode::StartPlay()
{
    const TCHAR* Line = FCommandLine::Get();
    FString Replay;
    FParse::Value(Line, TEXT("RaidReplay="), Replay);
    int32 Port = 0;
    FParse::Value(Line, TEXT("RaidPort="), Port);
    FParse::Value(Line, TEXT("RaidShots="), ShotFolder);
    FParse::Value(Line, TEXT("RaidShotEvery="), ShotEvery);
    FParse::Value(Line, TEXT("RaidShotCount="), ShotCount);

    const FTransform Place = FTransform::Identity;
    Stage = GetWorld()->SpawnActorDeferred<ARaidStageActor>(ARaidStageActor::StaticClass(), Place);
    if (Stage)
    {
        Stage->ReplayFile = Replay;
        if (Port > 0) Stage->Port = Port;
        Stage->FinishSpawning(Place);
    }
    Super::StartPlay();
}

void ARaidHostGameMode::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    APlayerController* Player = GetWorld()->GetFirstPlayerController();
    if (Stage && Player && Player->GetViewTarget() != Stage) Player->SetViewTarget(Stage);
    if (ShotFolder.IsEmpty()) return;

    Clock += DeltaSeconds;
    if (Clock < ShotEvery * (ShotsTaken + 1)) return;
    if (ShotsTaken < ShotCount)
    {
        const FString Path = FPaths::Combine(ShotFolder, FString::Printf(TEXT("shot-%02d.png"), ShotsTaken));
        FScreenshotRequest::RequestScreenshot(Path, false, false);
        ++ShotsTaken;
        return;
    }
    FPlatformMisc::RequestExit(false, TEXT("RaidHost screenshots done"));
}