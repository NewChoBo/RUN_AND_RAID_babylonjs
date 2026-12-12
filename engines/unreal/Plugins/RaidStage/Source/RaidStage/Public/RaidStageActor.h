#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
// Whole types, not declarations: the generated code destroys the TUniquePtr members below.
#include "RaidStageLink.h"
#include "StageCore.h"

#include "RaidStageActor.generated.h"

class UCameraComponent;
class UDirectionalLightComponent;
class UExponentialHeightFogComponent;
class UFont;
class UMaterialInstanceDynamic;
class UMaterialInterface;
class UProceduralMeshComponent;
class USceneComponent;
class USkeletalMeshComponent;
class UStaticMeshComponent;
class UTextRenderComponent;

/**
 * Draws the engine contract's stage in a level. It takes the bridge's envelopes from the game's page
 * over a local WebSocket (FRaidStageLink) or from a recorded file, hands them to the engine-free core
 * (StageCore.h) and copies the scene the core makes onto components: procedural meshes for statics
 * and draws, the baked skeletal or static mesh of each model's file with a cylinder standing in for
 * a missing one, text for labels, a camera with the grade, two directional lights and height fog.
 * Every decision the core can make without engine objects is made there and tested by the
 * conformance harness; this class only copies values.
 */
UCLASS()
class RAIDSTAGE_API ARaidStageActor : public AActor
{
    GENERATED_BODY()

public:
    ARaidStageActor();
    virtual ~ARaidStageActor() override;

    virtual void Tick(float DeltaSeconds) override;

    /** The port on 127.0.0.1 the game's page connects to with a WebSocket. */
    UPROPERTY(EditAnywhere, Category = "Raid Stage")
    int32 Port = 7782;

    /** Envelopes to draw instead of listening, one per line (Harness/Build/session.jsonl). */
    UPROPERTY(EditAnywhere, Category = "Raid Stage")
    FString ReplayFile;

    /**
     * The list setup.ps1 writes, below the project's Content folder: each baked file by its
     * path below the app's `public` folder, with the mesh, clips or image imported from it.
     */
    UPROPERTY(EditAnywhere, Category = "Raid Stage")
    FString AssetList = TEXT("StageAssets/stage-assets.json");

    /** An offline (bitmap) font for labels. The baked label font when unset. */
    UPROPERTY(EditAnywhere, Category = "Raid Stage")
    TObjectPtr<UFont> LabelFont;

    /**
     * Lit and opaque: vector parameter `Color` times vertex colour, texture parameter `Texture`.
     * Each of the four surfaces left unset is the one setup.ps1 baked, else the engine's basic shape.
     */
    UPROPERTY(EditAnywhere, Category = "Raid Stage")
    TObjectPtr<UMaterialInterface> LitMaterial;

    /** Unlit, translucent and two-sided: `Color` times vertex colour, opacity from both alphas. */
    UPROPERTY(EditAnywhere, Category = "Raid Stage")
    TObjectPtr<UMaterialInterface> InkMaterial;

    /** As the ink, blended additively. */
    UPROPERTY(EditAnywhere, Category = "Raid Stage")
    TObjectPtr<UMaterialInterface> AdditiveMaterial;

    /** As the ink, brightest at the outline. The ink stands in when it is unset. */
    UPROPERTY(EditAnywhere, Category = "Raid Stage")
    TObjectPtr<UMaterialInterface> ShellMaterial;

    /** Lux of a directional light at the contract's intensity 1. */
    UPROPERTY(EditAnywhere, Category = "Raid Stage")
    float LuxPerIntensity = 6.f;

protected:
    virtual void BeginPlay() override;
    virtual void EndPlay(const EEndPlayReason::Type Reason) override;

private:
    struct FModelCopy
    {
        USceneComponent* Root = nullptr;
        USceneComponent* Rig = nullptr;
        USkeletalMeshComponent* Skeletal = nullptr;
        FString Take;
    };

    struct FSlot
    {
        UProceduralMeshComponent* Mesh = nullptr;
        UMaterialInstanceDynamic* Material = nullptr;
        FString Built;
        TArray<UTextRenderComponent*> Words;
    };

    struct FPool
    {
        TArray<FSlot> Slots;
        int32 Used = 0;
    };

    UPROPERTY()
    TObjectPtr<USceneComponent> Origin;
    UPROPERTY()
    TObjectPtr<UCameraComponent> View;
    UPROPERTY()
    TObjectPtr<UDirectionalLightComponent> Sun;
    UPROPERTY()
    TObjectPtr<UDirectionalLightComponent> Rim;
    UPROPERTY()
    TObjectPtr<UExponentialHeightFogComponent> Fog;
    UPROPERTY()
    TObjectPtr<UProceduralMeshComponent> Sky;
    UPROPERTY()
    TObjectPtr<UMaterialInstanceDynamic> SkyMaterial;
    /** Components made at run time, kept from garbage collection. */
    UPROPERTY()
    TArray<TObjectPtr<UObject>> Made;

    TUniquePtr<RaidStage::IModelSource> Models;
    TUniquePtr<RaidStage::IPoseSource> Poses;
    TUniquePtr<RaidStage::Session> Bridge;
    TUniquePtr<RaidStage::LineReader> Lines;
    TUniquePtr<FRaidStageLink> Link;
    bool bReplaying = false;

    const RaidStage::Stage* Applied = nullptr;
    TMap<FString, FString> ModelKeys;
    TMap<FString, TArray<FModelCopy>> Copies;
    TArray<USceneComponent*> StaticRoots;
    TMap<FString, FPool> Pools;

    void Feed();
    void Rebuild(const RaidStage::Stage& Stage);
    void ApplyEnvironment(const RaidStage::Stage& Stage);
    void ApplyCamera(const RaidStage::Stage& Stage);
    void ApplyNodes(const RaidStage::Stage& Stage);
    void ApplyDraws(const RaidStage::Stage& Stage);
    void Clear();
    FModelCopy& CopyOf(const RaidStage::Stage& Stage, const FString& Model, int32 Index);
    FSlot& Take(const RaidStage::DrawItem& Item);
    UMaterialInterface* MaterialFor(const RaidStage::DrawItem& Item) const;
    UProceduralMeshComponent* NewMesh(USceneComponent* Parent);
    USkeletalMeshComponent* FindSkeletal(int32 Node) const;

    friend class FRaidStagePoses;
};
