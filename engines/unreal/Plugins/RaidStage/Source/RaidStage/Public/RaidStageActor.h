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
class UMeshComponent;
class UProceduralMeshComponent;
class USceneComponent;
class USkeletalMeshComponent;
class USkyLightComponent;
class UStaticMeshComponent;
class UTextRenderComponent;
class UTextureCube;

/**
 * Draws the engine contract's stage in a level. It takes the bridge's envelopes from the game's page
 * over a local WebSocket (FRaidStageLink) or from a recorded file, hands them to the engine-free core
 * (StageCore.h) and copies the scene the core makes onto components: procedural meshes for statics
 * and draws, the baked skeletal or static mesh of each model's file with a cylinder standing in for
 * a missing one, text for labels, a camera with the grade, two directional lights, a sky light for
 * the fill and height fog.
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

    /**
     * Label text: unlit, the vertex colour cut out by a font parameter. The baked one when unset,
     * else the engine's text material, which takes light.
     */
    UPROPERTY(EditAnywhere, Category = "Raid Stage")
    TObjectPtr<UMaterialInterface> LabelMaterial;

    /** A flashing model's overlay: unlit and translucent, `Color` at its alpha. The baked one when unset. */
    UPROPERTY(EditAnywhere, Category = "Raid Stage")
    TObjectPtr<UMaterialInterface> FlashMaterial;

    /**
     * Lux of a directional light at the contract's intensity 1. A white surface facing a light of
     * intensity 1 shows white at exposure 1 when this is pi: Unreal's diffuse is albedo / pi times lux.
     */
    UPROPERTY(EditAnywhere, Category = "Raid Stage")
    float LuxPerIntensity = UE_PI;

protected:
    virtual void BeginPlay() override;
    virtual void EndPlay(const EEndPlayReason::Type Reason) override;

private:
    /** A surface of a model's file, and the copies of it that show a node's look. */
    struct FSurface
    {
        UMaterialInterface* Original = nullptr;
        /** The original's parameters with the tint and texture offset. */
        UMaterialInstanceDynamic* Solid = nullptr;
        /** The same on the glTF importer's translucent parent, for a see-through node. */
        UMaterialInstanceDynamic* Faded = nullptr;
        bool bTriedFade = false;
        FLinearColor Base = FLinearColor::White;
        /** Each texture's offset and scale (`..._OffsetScale`) as imported. */
        TArray<TPair<FName, FLinearColor>> Offsets;
    };

    struct FModelCopy
    {
        USceneComponent* Root = nullptr;
        USceneComponent* Rig = nullptr;
        USkeletalMeshComponent* Skeletal = nullptr;
        /** The mesh with the file's surfaces: the skeletal or the static one. */
        UMeshComponent* Body = nullptr;
        TArray<FSurface> Surfaces;
        UMaterialInstanceDynamic* Flash = nullptr;
        /** A see-through node whose surfaces cannot fade: its body is hidden instead. */
        bool bFadeHides = false;
        /** The look last applied, so that a frame that keeps it touches nothing. */
        FString Look;
        /** The surfaces of its metal parts, each with the part's place in the model's parts. */
        TArray<TPair<UMaterialInstanceDynamic*, int32>> Metals;
        /** The metals setting and sun its metal parts last shone in. */
        FString Shine;
    };

    struct FSlot
    {
        UProceduralMeshComponent* Mesh = nullptr;
        UMaterialInstanceDynamic* Material = nullptr;
        FString Built;
        TArray<UTextRenderComponent*> Words;
        /** A label's text surface, with its outline. */
        UMaterialInstanceDynamic* Lettering = nullptr;
        /** The image shaping the surface (`Shape`) and how it reads it, as last set. */
        UTexture* Shape = nullptr;
        float Picture = 0;
        float Luminance = 0;
        /** The picture the core paints for the item (a bar's meter), and the `Built` it last showed. */
        UTexture2D* Painting = nullptr;
        FString Painted;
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
    /** The fill: a sky light from a white cube map, its lower half the ground colour. */
    UPROPERTY()
    TObjectPtr<USkyLightComponent> Fill;
    UPROPERTY()
    TObjectPtr<UTextureCube> FillCube;
    UPROPERTY()
    TObjectPtr<UProceduralMeshComponent> Sky;
    UPROPERTY()
    TObjectPtr<UMaterialInstanceDynamic> SkyMaterial;
    /** Components made at run time, kept from garbage collection. */
    UPROPERTY()
    TArray<TObjectPtr<UObject>> Made;
    /** Light, brush and skin masks made from the core's pixels, by kind, name and level, for every stage. */
    UPROPERTY()
    TMap<FString, TObjectPtr<UTexture2D>> Masks;
    /** What an unshaped surface reads in place of a mask. */
    UPROPERTY()
    TObjectPtr<UTexture> Unshaped;

    TUniquePtr<RaidStage::IModelSource> Models;
    TUniquePtr<RaidStage::IPoseSource> Poses;
    TUniquePtr<RaidStage::Session> Bridge;
    TUniquePtr<RaidStage::LineReader> Lines;
    TUniquePtr<FRaidStageLink> Link;
    bool bReplaying = false;
    /** A text's world size per size of its letters: the label font's cell over its em. */
    float LetterCell = 1.2f;

    const RaidStage::Stage* Applied = nullptr;
    TMap<FString, FString> ModelKeys;
    TMap<FString, TArray<FModelCopy>> Copies;
    TArray<USceneComponent*> StaticRoots;
    TMap<FString, FPool> Pools;

    void Feed();
    /** Send what the core answered. */
    void Reply();
    void Rebuild(const RaidStage::Stage& Stage);
    void ApplyEnvironment(const RaidStage::Stage& Stage);
    void ApplyCamera(const RaidStage::Stage& Stage);
    void ApplyNodes(const RaidStage::Stage& Stage);
    /** Tint, opacity, flash and texture offset of a node, on its copy's surfaces. */
    void ApplyLook(FModelCopy& Copy, const RaidStage::NodeView& Node);
    UMaterialInstanceDynamic* MakeLook(UMaterialInterface* Parent);
    /** Hang the model's parts on a copy's bones and paint the surfaces its paints name. */
    void Dress(FModelCopy& Copy, const RaidStage::ModelState& Model);
    /** Light the highlights of a copy's metal parts for the metals setting and the sun. */
    void ApplyShine(FModelCopy& Copy, const RaidStage::Stage& Stage, const std::string& Model);
    /** A plain lit surface of one colour, giving off `Glow` of it. */
    UMaterialInstanceDynamic* Plain(const RaidStage::LinearColor& Color, float Glow);
    void ApplyDraws(const RaidStage::Stage& Stage);
    /** The picture, image or mask that shapes a draw (`DrawItem::Painted`, `Image`, `Mask`) on its slot. */
    void ApplyShape(FSlot& Slot, const RaidStage::DrawItem& Item);
    /** The mask a draw names, made once with its smaller levels; null for one the core does not know. */
    UTexture2D* ShapeMask(const RaidStage::DrawItem& Item);
    void Clear();
    FModelCopy& CopyOf(const RaidStage::Stage& Stage, const FString& Model, int32 Index);
    FSlot& Take(const RaidStage::DrawItem& Item);
    UMaterialInterface* MaterialFor(const RaidStage::DrawItem& Item) const;
    UProceduralMeshComponent* NewMesh(USceneComponent* Parent);
    USkeletalMeshComponent* FindSkeletal(int32 Node) const;

    friend class FRaidStagePoses;
};
