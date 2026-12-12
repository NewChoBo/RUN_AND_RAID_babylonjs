#include "RaidStagePoseInstance.h"

#include "Animation/AnimSequence.h"
#include "AnimationRuntime.h"
#include "Engine/SkeletalMesh.h"
#include "Internationalization/Regex.h"

namespace
{
bool Finds(const FRegexPattern& Pattern, const FString& Name)
{
    FRegexMatcher Matcher(Pattern, Name);
    return Matcher.FindNext();
}

/** The importer turns spaces in bone names into `-`; the masks name the file's bones. */
bool NameFinds(const FRegexPattern& Pattern, const FString& Name)
{
    return Finds(Pattern, Name) || (Name.Contains(TEXT("-")) && Finds(Pattern, Name.Replace(TEXT("-"), TEXT(" "))));
}
}

bool FRaidPoseProxy::Evaluate(FPoseContext& Output)
{
    Output.ResetToRefPose();
    const FBoneContainer& Bones = Output.Pose.GetBoneContainer();
    TArray<float> Weights;
    Weights.SetNumZeroed(Output.Pose.GetNumBones());
    for (const FRaidPoseLayer& Layer : Layers)
    {
        if (!Layer.Sequence || Layer.Blend <= 0) continue;
        bool bCovers = false;
        for (const FCompactPoseBoneIndex Bone : Output.Pose.ForEachBoneIndex())
        {
            const int32 Mesh = Bones.MakeMeshPoseIndex(Bone).GetInt();
            const bool bInRegion =
                Layer.Region == INDEX_NONE || (BoneRegions.IsValidIndex(Mesh) ? BoneRegions[Mesh] : 0) == Layer.Region;
            Weights[Bone.GetInt()] = bInRegion ? FMath::Min(1.f, Layer.Blend) : 0.f;
            bCovers |= bInRegion;
        }
        if (!bCovers) continue;
        FPoseContext Sample(Output);
        FAnimationPoseData Sampled(Sample);
        Layer.Sequence->GetAnimationPose(Sampled, FAnimExtractContext(static_cast<double>(Layer.Seconds)));
        // Each bone is read before it is written, so the pose so far can take the result.
        FAnimationRuntime::BlendTwoPosesTogetherPerBone(Output.Pose, Sample.Pose, Weights, Output.Pose);
    }
    return true;
}

TArray<int32> URaidStagePoseInstance::Regions(const USkeletalMesh& Mesh, const std::vector<RaidStage::Contract::BoneMask>& Masks)
{
    const FReferenceSkeleton& Skeleton = Mesh.GetRefSkeleton();
    const int32 Count = Skeleton.GetNum();
    TArray<int32> Region;
    Region.SetNumZeroed(Count);
    for (int32 Mask = 0; Mask < static_cast<int32>(Masks.size()); ++Mask)
    {
        const RaidStage::Contract::BoneMask& Spec = Masks[Mask];
        const FRegexPattern Pattern(UTF8_TO_TCHAR(Spec.pattern.c_str()));
        const bool bAncestors = !Spec.ancestorsOf.empty();
        const FRegexPattern Of(UTF8_TO_TCHAR(Spec.ancestorsOf.c_str()));
        const FRegexPattern While(UTF8_TO_TCHAR(Spec.ancestorsWhile.c_str()));
        for (int32 Bone = 0; Bone < Count; ++Bone)
        {
            const FString Name = Skeleton.GetBoneName(Bone).ToString();
            if (Region[Bone] == 0 && NameFinds(Pattern, Name)) Region[Bone] = Mask + 1;
            if (!bAncestors || !NameFinds(Of, Name)) continue;
            for (int32 Parent = Skeleton.GetParentIndex(Bone);
                 Parent != INDEX_NONE && NameFinds(While, Skeleton.GetBoneName(Parent).ToString());
                 Parent = Skeleton.GetParentIndex(Parent))
                if (Region[Parent] == 0) Region[Parent] = Mask + 1;
        }
    }
    return Region;
}

void URaidStagePoseInstance::SetRegions(TArray<int32> InRegions)
{
    GetProxyOnGameThread<FRaidPoseProxy>().BoneRegions = MoveTemp(InRegions);
}

void URaidStagePoseInstance::SetLayers(TArray<FRaidPoseLayer> InLayers)
{
    Held.Reset(InLayers.Num());
    for (const FRaidPoseLayer& Layer : InLayers)
        if (Layer.Sequence) Held.AddUnique(Layer.Sequence);
    GetProxyOnGameThread<FRaidPoseProxy>().Layers = MoveTemp(InLayers);
}

FAnimInstanceProxy* URaidStagePoseInstance::CreateAnimInstanceProxy()
{
    return new FRaidPoseProxy(this);
}

void URaidStagePoseInstance::DestroyAnimInstanceProxy(FAnimInstanceProxy* InProxy)
{
    delete static_cast<FRaidPoseProxy*>(InProxy);
}
