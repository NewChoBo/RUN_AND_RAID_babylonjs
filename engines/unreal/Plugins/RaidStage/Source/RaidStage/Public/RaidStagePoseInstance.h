#pragma once

#include "CoreMinimal.h"
#include "Animation/AnimInstance.h"
#include "Animation/AnimInstanceProxy.h"
#include "StageContract.h"

#include "RaidStagePoseInstance.generated.h"

class UAnimSequence;
class USkeletalMesh;

/** A clip sampled at a time and laid over the pose before it, on every bone or on a region's. */
struct FRaidPoseLayer
{
    const UAnimSequence* Sequence = nullptr;
    float Seconds = 0;
    /** The clip's share of the result of this blend; the rest is the pose before it. */
    float Blend = 0;
    /** The region whose bones the layer covers, or INDEX_NONE for every bone. */
    int32 Region = INDEX_NONE;
};

/** Evaluates the layers on the animation thread: each sampled pose blended per bone over the last. */
struct FRaidPoseProxy : public FAnimInstanceProxy
{
    using FAnimInstanceProxy::FAnimInstanceProxy;

    TArray<FRaidPoseLayer> Layers;
    /** The region of each bone of the mesh's reference skeleton: 0 for no mask, else the mask's place plus one. */
    TArray<int32> BoneRegions;

    virtual bool Evaluate(FPoseContext& Output) override;
};

/**
 * The pose of a model's copy as the contract's pose layers: the bind pose, then each layer's clip at
 * its time blended over it per bone with FAnimationRuntime::BlendTwoPosesTogetherPerBone, the weight
 * the layer's blend on the bones of its region and nothing on the others. Babylon's pose sampler does
 * the same one bone at a time.
 */
UCLASS(Transient, NotBlueprintable)
class RAIDSTAGE_API URaidStagePoseInstance : public UAnimInstance
{
    GENERATED_BODY()

public:
    /**
     * The region of each bone of the mesh: the first mask whose pattern finds the bone's name, or
     * whose `ancestorsOf` finds a descendant reached through parents that `ancestorsWhile` finds.
     * A name is tried as imported and with the importer's `-` back to a space.
     */
    static TArray<int32> Regions(const USkeletalMesh& Mesh, const std::vector<RaidStage::Contract::BoneMask>& Masks);

    void SetRegions(TArray<int32> InRegions);
    /** The layers of the next evaluation, in order. The sequences are kept from garbage collection. */
    void SetLayers(TArray<FRaidPoseLayer> InLayers);

protected:
    virtual FAnimInstanceProxy* CreateAnimInstanceProxy() override;
    virtual void DestroyAnimInstanceProxy(FAnimInstanceProxy* InProxy) override;

private:
    UPROPERTY(Transient)
    TArray<TObjectPtr<const UAnimSequence>> Held;
};
