#include "RaidStageActor.h"

#include "Animation/AnimSequence.h"
#include "Camera/CameraComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/ExponentialHeightFogComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "Components/SkyLightComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Components/TextRenderComponent.h"
#include "Engine/Engine.h"
#include "Engine/Font.h"
#include "Engine/GameViewportClient.h"
#include "Engine/SkeletalMesh.h"
#include "Engine/StaticMesh.h"
#include "Engine/Texture2D.h"
#include "Engine/TextureCube.h"
#include "GameFramework/PlayerController.h"
#include "HAL/IConsoleManager.h"
#include "Internationalization/Regex.h"
#include "Components/MeshComponent.h"
#include "Materials/MaterialInstance.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "ProceduralMeshComponent.h"
#include "RaidStageLink.h"
#include "RaidStagePoseInstance.h"
#include "StageCore.h"
#include "StageJson.h"
#include "TextureResource.h"
#if WITH_EDITOR
#include "AnimationRuntime.h"
#include "Rendering/SkeletalMeshLODModel.h"
#include "Rendering/SkeletalMeshModel.h"
#endif

namespace
{
FVector ToVector(const RaidStage::UeVector& Value) { return FVector(Value.X, Value.Y, Value.Z); }
FRotator ToRotator(const RaidStage::UeRotator& Value) { return FRotator(Value.Pitch, Value.Yaw, Value.Roll); }
FLinearColor ToColor(const RaidStage::LinearColor& Value) { return FLinearColor(Value.R, Value.G, Value.B, Value.A); }
FString ToText(const std::string& Value) { return FString(UTF8_TO_TCHAR(Value.c_str())); }
std::string ToUtf8(const FString& Value) { return std::string(TCHAR_TO_UTF8(*Value)); }

const FName ColorParameter(TEXT("Color"));
const FName TextureParameter(TEXT("Texture"));
/** The lit surface's own light, as a share of its colour. */
const FName GlowParameter(TEXT("Glow"));
/** The image that shapes an unlit surface, and whether it is a picture or shows in its brightness. */
const FName MaskParameter(TEXT("Mask"));
const FName PictureParameter(TEXT("Picture"));
const FName LuminanceParameter(TEXT("Luminance"));
const FName ShineParameter(TEXT("Shine"));
const FName ShinePowerParameter(TEXT("ShinePower"));
const FName SunDirectionParameter(TEXT("SunDirection"));
const FName SunLightParameter(TEXT("SunLight"));
/** The label text's outline colour, and how far of its font's distance field the outline reaches. */
const FName OutlineParameter(TEXT("Outline"));
const FName ReachParameter(TEXT("Reach"));
/**
 * The distance field's fall per letter size of the baked label font. The importer spreads half the
 * field over its scan radius (half the letters' size) and the letters' deepest inside, a few pixels
 * more, so an outline a share of the letters wide takes a little less of the field than that share.
 */
constexpr float ReachPerLetter = 0.9f;
/** The glTF importer's base colour factor of a surface. */
const FName BaseColorFactor(TEXT("BaseColorFactor"));

/** Copy a core mesh into section 0 of a procedural mesh. */
void FillMesh(UProceduralMeshComponent* Mesh, const RaidStage::MeshData& Data)
{
    TArray<FVector> Vertices;
    TArray<FVector> Normals;
    TArray<FVector2D> Coords;
    TArray<FLinearColor> Colors;
    TArray<int32> Triangles;
    Vertices.Reserve(Data.Positions.size());
    for (const RaidStage::UeVector& Position : Data.Positions) Vertices.Add(ToVector(Position));
    for (const RaidStage::UeVector& Normal : Data.Normals) Normals.Add(ToVector(Normal));
    for (const RaidStage::TexCoord& Coord : Data.Coords) Coords.Add(FVector2D(Coord.U, Coord.V));
    for (const RaidStage::LinearColor& Color : Data.Colors) Colors.Add(ToColor(Color));
    Triangles.Append(Data.Triangles.data(), static_cast<int32>(Data.Triangles.size()));
    Mesh->CreateMeshSection_LinearColor(0, Vertices, Triangles, Normals, Coords, Colors, TArray<FProcMeshTangent>(), false);
}

/**
 * The names an importer may give a glTF bone: as it is, or with each space written as `-` (as
 * Interchange does) or `_`, and each dot as `_` (as Interchange does) or `-`.
 */
TArray<FString> BoneNames(const std::string& Bone)
{
    const FString Name = ToText(Bone);
    TArray<FString> Names{Name};
    for (const TCHAR* Space : {TEXT("-"), TEXT("_")})
        for (const TCHAR* Dot : {TEXT("_"), TEXT("-")})
            Names.AddUnique(Name.Replace(TEXT(" "), Space).Replace(TEXT("."), Dot));
    return Names;
}

/**
 * The files setup.ps1 imported, from the list it writes: each by its path below the app's
 * `public` folder (`RaidStage::BakedKey`), with the mesh and the clip sequences or the image made
 * from it. The page reads the same names from `hello` to know which stages the engine can draw.
 */
class FBakedAssets final : public RaidStage::IModelSource
{
public:
    struct FModel
    {
        FString Mesh;
        /** The glTF animation names, with the sequences imported from them. */
        TMap<FString, FString> Clips;
    };

    /** Read the list. A missing list is a bake of nothing. */
    explicit FBakedAssets(const FString& File)
    {
        FString Text;
        if (!FFileHelper::LoadFileToString(Text, *File))
        {
            UE_LOG(LogTemp, Warning, TEXT("Raid stage has no baked assets at %s: every model is a stand-in"), *File);
            return;
        }
        RaidStage::Json::Value List;
        std::string Error;
        if (!RaidStage::Json::Parse(ToUtf8(Text), List, Error) || !List.IsObject())
        {
            UE_LOG(LogTemp, Error, TEXT("Raid stage cannot read %s: %s"), *File, *ToText(Error));
            return;
        }
        const auto Members = [](const RaidStage::Json::Value* Object, auto&& Each) {
            if (!Object || !Object->IsObject()) return;
            for (std::size_t Index = 0; Index < Object->Keys.size() && Index < Object->Items.size(); ++Index)
                Each(ToText(Object->Keys[Index]), Object->Items[Index]);
        };
        Members(List.Find("models"), [this](const FString& Key, const RaidStage::Json::Value& Entry) {
            FModel Model;
            if (const RaidStage::Json::Value* Mesh = Entry.Find("mesh")) Model.Mesh = ToText(Mesh->Text);
            if (Model.Mesh.IsEmpty()) return;
            if (const RaidStage::Json::Value* Clips = Entry.Find("clips"); Clips && Clips->IsObject())
                for (std::size_t Index = 0; Index < Clips->Keys.size() && Index < Clips->Items.size(); ++Index)
                    Model.Clips.Add(ToText(Clips->Keys[Index]), ToText(Clips->Items[Index].Text));
            Models.Add(Key, MoveTemp(Model));
            Files.push_back(ToUtf8(Key));
        });
        Members(List.Find("textures"), [this](const FString& Key, const RaidStage::Json::Value& Entry) {
            if (Entry.Text.empty()) return;
            Textures.Add(Key, ToText(Entry.Text));
            Files.push_back(ToUtf8(Key));
        });
        if (const RaidStage::Json::Value* Font = List.Find("font")) LabelFont = ToText(Font->Text);
        Members(List.Find("materials"), [this](const FString& Key, const RaidStage::Json::Value& Entry) {
            if (!Entry.Text.empty()) Materials.Add(Key, ToText(Entry.Text));
        });
    }

    std::vector<std::string> Assets() const override { return Files; }

    bool Describe(const std::string& Asset, RaidStage::ModelAsset& Out) const override
    {
        const FModel* Model = Models.Find(ToText(Asset));
        if (!Model) return false;
        FBox Box(ForceInit);
        // Loaded as what it is: asking for the wrong class logs a warning.
        UObject* Mesh = LoadObject<UObject>(nullptr, *Model->Mesh);
        if (const USkeletalMesh* Skeletal = Cast<USkeletalMesh>(Mesh))
            Box = Skeletal->GetImportedBounds().GetBox();
        else if (const UStaticMesh* Static = Cast<UStaticMesh>(Mesh))
            Box = Static->GetBoundingBox();
        else
            return false;
        Out.Min = {Box.Min.X, Box.Min.Y, Box.Min.Z};
        Out.Max = {Box.Max.X, Box.Max.Y, Box.Max.Z};
        for (const TPair<FString, FString>& Clip : Model->Clips)
            if (const UAnimSequence* Sequence = LoadObject<UAnimSequence>(nullptr, *Clip.Value))
                Out.Clips.push_back({ToUtf8(Clip.Key), Sequence->GetPlayLength()});
        return true;
    }

    bool BoundVertices(const std::string& Asset, const std::string& Bone, std::vector<RaidStage::UeVector>& Out) const override
    {
        Out.clear();
#if WITH_EDITOR
        // The skin as imported, before the engine packed it for drawing: the host runs in the
        // editor, which keeps it. A cooked game has only the packed buffers and measures nothing.
        const FModel* Model = Models.Find(ToText(Asset));
        const USkeletalMesh* Skeletal = Model ? Cast<USkeletalMesh>(LoadObject<UObject>(nullptr, *Model->Mesh)) : nullptr;
        const FSkeletalMeshModel* Imported = Skeletal ? Skeletal->GetImportedModel() : nullptr;
        if (!Imported || Imported->LODModels.IsEmpty()) return false;
        const FReferenceSkeleton& Skeleton = Skeletal->GetRefSkeleton();
        int32 Index = INDEX_NONE;
        for (const FString& Candidate : BoneNames(Bone))
            if ((Index = Skeleton.FindBoneIndex(FName(*Candidate))) != INDEX_NONE) break;
        if (Index == INDEX_NONE) return false;
        // The bone as the skin binds it, in the mesh's space.
        const FTransform Bind = FAnimationRuntime::GetComponentSpaceTransformRefPose(Skeleton, Index);
        // A glTF weight of 0.99, as Unreal keeps weights in sixteen bits.
        const uint32 Least = static_cast<uint32>(0.99 * 65535);
        for (const FSkelMeshSection& Section : Imported->LODModels[0].Sections)
            for (const FSoftSkinVertex& Vertex : Section.SoftVertices)
            {
                int32 Strongest = 0;
                for (int32 Influence = 1; Influence < MAX_TOTAL_INFLUENCES; ++Influence)
                    if (Vertex.InfluenceWeights[Influence] > Vertex.InfluenceWeights[Strongest]) Strongest = Influence;
                const int32 Local = Vertex.InfluenceBones[Strongest];
                if (Vertex.InfluenceWeights[Strongest] < Least || !Section.BoneMap.IsValidIndex(Local) || Section.BoneMap[Local] != Index)
                    continue;
                const FVector Point = Bind.InverseTransformPosition(FVector(Vertex.Position));
                Out.push_back({Point.X, Point.Y, Point.Z});
            }
        return true;
#else
        (void)Asset;
        (void)Bone;
        return false;
#endif
    }

    const FModel* Model(const FString& Key) const { return Models.Find(Key); }
    const FString* Texture(const FString& Key) const { return Textures.Find(Key); }

    /** The sequence imported from a clip of a model's file, loaded once while something holds it. */
    const UAnimSequence* Sequence(const FModel* Source, const FString& Take) const
    {
        const FString* Path = Source ? Source->Clips.Find(Take) : nullptr;
        if (!Path) return nullptr;
        TWeakObjectPtr<const UAnimSequence>& Known = Sequences.FindOrAdd(*Path);
        if (!Known.IsValid()) Known = LoadObject<UAnimSequence>(nullptr, **Path);
        return Known.Get();
    }
    FString LabelFont;

    /** The surface the bake made for a role (lit, ink, dditive, shell), if it made one. */
    UMaterialInterface* Material(const TCHAR* Role) const
    {
        const FString* Path = Materials.Find(Role);
        return Path ? LoadObject<UMaterialInterface>(nullptr, **Path) : nullptr;
    }

private:
    std::vector<std::string> Files;
    TMap<FString, FModel> Models;
    TMap<FString, FString> Textures;
    TMap<FString, FString> Materials;
    mutable TMap<FString, TWeakObjectPtr<const UAnimSequence>> Sequences;
};

const FBakedAssets& BakedOf(const RaidStage::IModelSource& Models) { return static_cast<const FBakedAssets&>(Models); }

/**
 * The bone of a mesh by its glTF name, under any name an importer gives it (`BoneNames`). None
 * when the mesh has no such bone.
 */
FName FindBone(const USkeletalMeshComponent& Skeletal, const std::string& Bone)
{
    for (const FString& Candidate : BoneNames(Bone))
        if (Skeletal.GetBoneIndex(FName(*Candidate)) != INDEX_NONE) return FName(*Candidate);
    return NAME_None;
}

/** The look features the actor applies with the engine's own settings, for `hello`. */
const std::vector<std::string> AppliedFeatures = {"shadows", "postProcessing", "antialiasing", "grading", "rimLight"};
} // namespace

/** Bones of the posed copies, for shapes and trails that hang on them. */
class FRaidStagePoses final : public RaidStage::IPoseSource
{
public:
    explicit FRaidStagePoses(const ARaidStageActor& InActor) : Actor(InActor) {}

    bool BonePoint(std::int32_t Node, const std::string& Bone, const RaidStage::UeVector& Local, RaidStage::UeVector& Out) const override
    {
        const USkeletalMeshComponent* Skeletal = Actor.FindSkeletal(Node);
        if (!Skeletal) return false;
        const int32 Index = Skeletal->GetBoneIndex(FindBone(*Skeletal, Bone));
        if (Index == INDEX_NONE) return false;
        const FVector Point = Skeletal->GetBoneTransform(Index).TransformPosition(ToVector(Local));
        Out = {Point.X, Point.Y, Point.Z};
        return true;
    }

private:
    const ARaidStageActor& Actor;
};

ARaidStageActor::ARaidStageActor()
{
    PrimaryActorTick.bCanEverTick = true;
    Origin = CreateDefaultSubobject<USceneComponent>(TEXT("Origin"));
    RootComponent = Origin;
    View = CreateDefaultSubobject<UCameraComponent>(TEXT("View"));
    View->SetupAttachment(Origin);
    View->bConstrainAspectRatio = false;
    Sun = CreateDefaultSubobject<UDirectionalLightComponent>(TEXT("Sun"));
    Sun->SetupAttachment(Origin);
    Rim = CreateDefaultSubobject<UDirectionalLightComponent>(TEXT("Rim"));
    Rim->SetupAttachment(Origin);
    Rim->SetCastShadows(false);
    Fog = CreateDefaultSubobject<UExponentialHeightFogComponent>(TEXT("Fog"));
    Fog->SetupAttachment(Origin);
    // A hemispheric fill is a sky of one colour over a ground of another.
    Fill = CreateDefaultSubobject<USkyLightComponent>(TEXT("Fill"));
    Fill->SetupAttachment(Origin);
    Fill->SetMobility(EComponentMobility::Movable);
    Fill->SourceType = SLS_SpecifiedCubemap;
    Fill->bLowerHemisphereIsBlack = true;
    Fill->SetCastShadows(false);
}

ARaidStageActor::~ARaidStageActor() = default;

void ARaidStageActor::BeginPlay()
{
    Super::BeginPlay();
    TUniquePtr<FBakedAssets> Baked = MakeUnique<FBakedAssets>(FPaths::ProjectContentDir() / AssetList);
    if (!LitMaterial) LitMaterial = Baked->Material(TEXT("lit"));
    if (!InkMaterial) InkMaterial = Baked->Material(TEXT("ink"));
    if (!AdditiveMaterial) AdditiveMaterial = Baked->Material(TEXT("additive"));
    if (!ShellMaterial) ShellMaterial = Baked->Material(TEXT("shell"));
    if (!LabelMaterial) LabelMaterial = Baked->Material(TEXT("text"));
    if (!FlashMaterial) FlashMaterial = Baked->Material(TEXT("flash"));
    if (!LitMaterial) LitMaterial = LoadObject<UMaterialInterface>(nullptr, TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"));
    if (!InkMaterial) InkMaterial = LitMaterial;
    if (!AdditiveMaterial) AdditiveMaterial = InkMaterial;
    if (!ShellMaterial) ShellMaterial = InkMaterial;
    if (!LabelFont && !Baked->LabelFont.IsEmpty()) LabelFont = LoadObject<UFont>(nullptr, *Baked->LabelFont);
    // The engine's default font has no Hangul; a runtime font cannot draw text in the world.
    if (LabelFont && LabelFont->FontCacheType != EFontCacheType::Offline) LabelFont = nullptr;
    // Text's world size is the font's tallest cell, padding and all; the letters are the size
    // the font was rendered at.
    if (LabelFont && LabelFont->ImportOptions.Height > 0)
        LetterCell = LabelFont->GetMaxCharHeight() / LabelFont->ImportOptions.Height;
    Models = MoveTemp(Baked);
    Poses = MakeUnique<FRaidStagePoses>(*this);
    Bridge = MakeUnique<RaidStage::Session>(*Models);
    Bridge->Announce(AppliedFeatures);
    Lines = MakeUnique<RaidStage::LineReader>();
    if (!ReplayFile.IsEmpty())
    {
        TArray<uint8> Bytes;
        bReplaying = FFileHelper::LoadFileToArray(Bytes, *ReplayFile);
        if (bReplaying) Lines->Append(reinterpret_cast<const char*>(Bytes.GetData()), static_cast<std::size_t>(Bytes.Num()));
        else UE_LOG(LogTemp, Error, TEXT("Raid stage cannot read %s"), *ReplayFile);
    }
    else
    {
        Link = MakeUnique<FRaidStageLink>();
        Link->SetGreeting([this]() { return Bridge->Greeting(); });
        const bool bListening = Link->Listen(Port);
        UE_CLOG(!bListening, LogTemp, Error, TEXT("Raid stage cannot listen on ws://127.0.0.1:%d"), Port);
        UE_CLOG(bListening, LogTemp, Display, TEXT("Raid stage waits for the game on ws://127.0.0.1:%d"), Port);
    }
    Sky = NewMesh(Origin);
    FillMesh(Sky, RaidStage::UnitMesh("shape sphere"));
    SkyMaterial = UMaterialInstanceDynamic::Create(InkMaterial, this);
    Sky->SetMaterial(0, SkyMaterial);
    Sky->SetVisibility(false);
    // The fill's sky is white; its colour and strength are the light's.
    FillCube = UTextureCube::CreateTransient(4, 4, PF_B8G8R8A8);
    if (FTexturePlatformData* Data = FillCube ? FillCube->GetPlatformData() : nullptr; Data && Data->Mips.Num() > 0)
    {
        FByteBulkData& Bytes = Data->Mips[0].BulkData;
        FMemory::Memset(Bytes.Lock(LOCK_READ_WRITE), 0xFF, Bytes.GetBulkDataSize());
        Bytes.Unlock();
        FillCube->SRGB = false;
        FillCube->UpdateResource();
        Fill->SetCubemap(FillCube);
    }
    if (APlayerController* Player = GetWorld()->GetFirstPlayerController()) Player->SetViewTarget(this);
}

void ARaidStageActor::EndPlay(const EEndPlayReason::Type Reason)
{
    Link.Reset();
    Clear();
    Super::EndPlay(Reason);
}

UProceduralMeshComponent* ARaidStageActor::NewMesh(USceneComponent* Parent)
{
    UProceduralMeshComponent* Mesh = NewObject<UProceduralMeshComponent>(this);
    Mesh->SetupAttachment(Parent);
    Mesh->SetCastShadow(false);
    Mesh->RegisterComponent();
    Made.Add(Mesh);
    return Mesh;
}

void ARaidStageActor::Feed()
{
    std::string Line;
    if (!bReplaying)
    {
        if (!Link) return;
        std::vector<std::string> Envelopes;
        const bool bLeft = Link->Poll(Envelopes);
        for (const std::string& Envelope : Envelopes) Bridge->Receive(Envelope);
        // A page that went without closing its session leaves no stage behind.
        if (bLeft && Bridge->ActiveSession() > 0)
            Bridge->Receive("{\"session\":" + std::to_string(Bridge->ActiveSession()) + ",\"kind\":\"close\"}");
        return;
    }
    // A recording draws one frame a tick: its pump markers end each batch.
    while (Lines->Next(Line))
    {
        if (Line.find("\"kind\":\"pump\"") != std::string::npos) return;
        Bridge->Receive(Line);
    }
}

void ARaidStageActor::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    if (!Bridge) return;
    Feed();
    const bool bPresented = Bridge->Pump();
    Reply();
    RaidStage::Stage* Stage = Bridge->Current();
    if (!Stage || !Stage->Loaded())
    {
        if (Applied) Clear();
        return;
    }
    if (Stage != Applied) Rebuild(*Stage);
    if (!bPresented) return;
    ApplyEnvironment(*Stage);
    ApplyCamera(*Stage);
    ApplyNodes(*Stage);
    // Draws on bones and the poses the frame asked for read the nodes as posed above.
    Bridge->Draw(*Poses);
    Reply();
    ApplyDraws(*Stage);
}

void ARaidStageActor::Reply()
{
    for (const std::string& Envelope : Bridge->TakeReplies())
    {
        if (Link) Link->Send(Envelope);
        if (Envelope.find("\"kind\":\"failed\"") != std::string::npos) UE_LOG(LogTemp, Warning, TEXT("Raid stage: %s"), *ToText(Envelope));
    }
}

void ARaidStageActor::Clear()
{
    for (const TObjectPtr<UObject>& Item : Made)
        if (USceneComponent* Component = Cast<USceneComponent>(Item.Get()); Component && Component != Sky.Get()) Component->DestroyComponent();
    Made.Reset();
    if (Sky) Made.Add(Sky);
    Copies.Reset();
    ModelKeys.Reset();
    StaticRoots.Reset();
    Pools.Reset();
    Applied = nullptr;
}

void ARaidStageActor::Rebuild(const RaidStage::Stage& Stage)
{
    Clear();
    Applied = &Stage;
    for (const RaidStage::StaticView& Static : Stage.Statics())
    {
        USceneComponent* Root = NewObject<USceneComponent>(this);
        Root->SetupAttachment(Origin);
        Root->RegisterComponent();
        Made.Add(Root);
        StaticRoots.Add(Root);
        for (const RaidStage::StaticPart& Part : Static.Parts)
        {
            UProceduralMeshComponent* Mesh = NewMesh(Root);
            FillMesh(Mesh, Part.Mesh.empty() ? Part.Own : RaidStage::UnitMesh(Part.Mesh));
            Mesh->SetRelativeTransform(FTransform(ToRotator(Part.Rotation), ToVector(Part.Location), ToVector(Part.Scale)));
            Mesh->SetCastShadow(Part.CastShadows);
            Mesh->bReceivesDecals = false;
            UMaterialInstanceDynamic* Material = UMaterialInstanceDynamic::Create(LitMaterial, this);
            Material->SetVectorParameterValue(ColorParameter, ToColor(Part.Color));
            if (const FString* Image = Part.TextureAsset.empty() ? nullptr : BakedOf(*Models).Texture(ToText(Part.TextureAsset)))
                if (UTexture2D* Texture = LoadObject<UTexture2D>(nullptr, **Image))
                    Material->SetTextureParameterValue(TextureParameter, Texture);
            Mesh->SetMaterial(0, Material);
        }
    }
}

void ARaidStageActor::ApplyEnvironment(const RaidStage::Stage& Stage)
{
    const RaidStage::EnvironmentView& Environment = Stage.Environment();
    const auto Light = [this](UDirectionalLightComponent* Component, const RaidStage::LightView& Source, bool bShadows) {
        Component->SetVisibility(Source.Enabled);
        Component->SetWorldRotation(ToRotator(RaidStage::LookRotator(Source.Direction)));
        Component->SetLightColor(ToColor(Source.Color));
        Component->SetIntensity(Source.Intensity * LuxPerIntensity);
        Component->SetCastShadows(bShadows);
    };
    Light(Sun, Environment.Sun, Environment.Shadows);
    Light(Rim, Environment.Rim, false);
    // Near shadows end 40 m from the camera; wide ones reach across a field.
    Sun->SetDynamicShadowDistanceMovableLight(Stage.Options().shadows == "wide" ? 15000.f : 4000.f);
    const RaidStage::Scene& Scene = Stage.Current();
    Fog->SetVisibility(Environment.Fog);
    Fog->SetFogInscatteringColor(ToColor(Environment.FogColor));
    Fog->SetStartDistance(static_cast<float>(Scene.FogStart));
    Fog->SetFogCutoffDistance(static_cast<float>(Scene.FogEnd));
    SkyMaterial->SetVectorParameterValue(ColorParameter, ToColor(Environment.Background));
    // The fill's sky light: the sky colour above, the ground colour below, in linear light.
    const FLinearColor FillSky = ToColor(Environment.FillSky), FillGround = ToColor(Environment.FillGround);
    const float FillStrength = FillSky.GetMax();
    const FLinearColor FillTint = FillStrength > 0 ? FillSky / FillStrength : FLinearColor::White;
    const auto Ratio = [](float Ground, float Sky) { return Sky > 1e-4f ? Ground / Sky : 0.f; };
    const FLinearColor Below(Ratio(FillGround.R, FillSky.R), Ratio(FillGround.G, FillSky.G), Ratio(FillGround.B, FillSky.B));
    if (!FMath::IsNearlyEqual(Fill->Intensity, FillStrength) || Fill->LightColor != FillTint.ToFColor(true) || !Fill->LowerHemisphereColor.Equals(Below))
    {
        Fill->SetIntensity(FillStrength);
        Fill->SetLightColor(FillTint);
        Fill->SetLowerHemisphereColor(Below);
        Fill->RecaptureSky();
    }
    // The grade, bloom and vignette are the camera's post-process settings. Exposure is fixed: the
    // contract's lights are tuned for a white point of 1, as Babylon draws them.
    FPostProcessSettings& Post = View->PostProcessSettings;
    View->PostProcessBlendWeight = 1.f;
    Post.bOverride_AutoExposureMethod = true;
    Post.AutoExposureMethod = AEM_Manual;
    Post.bOverride_AutoExposureApplyPhysicalCameraExposure = true;
    Post.AutoExposureApplyPhysicalCameraExposure = 0;
    Post.bOverride_AutoExposureBias = true;
    Post.AutoExposureBias = FMath::Log2(FMath::Max(Environment.Exposure, 0.01f));
    // Babylon's ACES curve when the grade tone-maps, else the frame clipped as it is.
    Post.bOverride_ToneCurveAmount = true;
    Post.ToneCurveAmount = Environment.ToneMapping ? 1.f : 0.f;
    Post.bOverride_ExpandGamut = true;
    Post.ExpandGamut = 0.f;
    Post.bOverride_BlueCorrection = true;
    Post.BlueCorrection = 0.f;
    // The contract has no ambient occlusion or local exposure.
    Post.bOverride_AmbientOcclusionIntensity = true;
    Post.AmbientOcclusionIntensity = 0.f;
    Post.bOverride_LocalExposureHighlightContrastScale = true;
    Post.LocalExposureHighlightContrastScale = 1.f;
    Post.bOverride_LocalExposureShadowContrastScale = true;
    Post.LocalExposureShadowContrastScale = 1.f;
    Post.bOverride_ColorContrast = true;
    Post.ColorContrast = FVector4(Environment.Contrast, Environment.Contrast, Environment.Contrast, 1);
    Post.bOverride_ColorSaturation = true;
    Post.ColorSaturation = FVector4(Environment.Saturation, Environment.Saturation, Environment.Saturation, 1);
    Post.bOverride_BloomIntensity = true;
    Post.BloomIntensity = Environment.Bloom;
    Post.bOverride_VignetteIntensity = true;
    Post.VignetteIntensity = FMath::Clamp(Environment.Vignette, 0.f, 1.f);
    // Smooth edges: the engine's temporal super resolution, or none.
    static IConsoleVariable* const Antialiasing = IConsoleManager::Get().FindConsoleVariable(TEXT("r.AntiAliasingMethod"));
    const int32 Method = Environment.Antialiasing ? 4 : 0;
    if (Antialiasing && Antialiasing->GetInt() != Method) Antialiasing->Set(Method, ECVF_SetByGameSetting);
}

void ARaidStageActor::ApplyCamera(const RaidStage::Stage& Stage)
{
    const RaidStage::CameraView& Camera = Stage.Current().Camera;
    View->SetWorldLocationAndRotation(ToVector(Camera.Location), ToRotator(Camera.Rotation));
    FVector2D Size(16, 9);
    if (GEngine && GEngine->GameViewport) GEngine->GameViewport->GetViewportSize(Size);
    View->SetFieldOfView(static_cast<float>(RaidStage::HorizontalFov(Camera.VerticalFov, Size.Y > 0 ? Size.X / Size.Y : 16.0 / 9.0)));
    // The sky is a sphere round the eye, just inside the far plane.
    Sky->SetVisibility(true);
    Sky->SetWorldLocation(ToVector(Camera.Location));
    Sky->SetWorldScale3D(FVector(Camera.Far * 0.9 / 50));
}

ARaidStageActor::FModelCopy& ARaidStageActor::CopyOf(const RaidStage::Stage& Stage, const FString& Model, int32 Index)
{
    const auto Found = Stage.Models().find(ToUtf8(Model));
    const FString Key = Found == Stage.Models().end() ? FString() : ToText(Found->second.Key);
    TArray<FModelCopy>& List = Copies.FindOrAdd(Model);
    // A model loaded again with another spec makes new copies.
    if (const FString* Known = ModelKeys.Find(Model); !Known || *Known != Key)
    {
        for (FModelCopy& Copy : List)
            if (Copy.Root) Copy.Root->DestroyComponent();
        List.Reset();
        ModelKeys.Add(Model, Key);
    }
    while (List.Num() <= Index)
    {
        FModelCopy Copy;
        Copy.Root = NewObject<USceneComponent>(this);
        Copy.Root->SetupAttachment(Origin);
        Copy.Root->RegisterComponent();
        Made.Add(Copy.Root);
        Copy.Rig = NewObject<USceneComponent>(this);
        Copy.Rig->SetupAttachment(Copy.Root);
        Copy.Rig->RegisterComponent();
        Made.Add(Copy.Rig);
        const bool bBaked = Found != Stage.Models().end() && !Found->second.StandIn;
        const FBakedAssets::FModel* Source = bBaked ? BakedOf(*Models).Model(ToText(RaidStage::BakedKey(Found->second.Spec.url))) : nullptr;
        UObject* Mesh = Source ? LoadObject<UObject>(nullptr, *Source->Mesh) : nullptr;
        USkeletalMesh* Skeletal = Cast<USkeletalMesh>(Mesh);
        UStaticMesh* Static = Cast<UStaticMesh>(Mesh);
        if (Skeletal)
        {
            Copy.Skeletal = NewObject<USkeletalMeshComponent>(this);
            Copy.Skeletal->SetupAttachment(Copy.Rig);
            Copy.Skeletal->SetSkeletalMesh(Skeletal);
            Copy.Skeletal->SetRelativeRotation(FRotator(0, RaidStage::ImportYaw, 0));
            Copy.Skeletal->SetAnimationMode(EAnimationMode::AnimationBlueprint);
            Copy.Skeletal->SetAnimInstanceClass(URaidStagePoseInstance::StaticClass());
            Copy.Skeletal->RegisterComponent();
            if (URaidStagePoseInstance* Pose = Cast<URaidStagePoseInstance>(Copy.Skeletal->GetAnimInstance()))
                Pose->SetRegions(URaidStagePoseInstance::Regions(*Skeletal, Found->second.Spec.masks));
            Made.Add(Copy.Skeletal);
            Copy.Body = Copy.Skeletal;
        }
        else if (Static)
        {
            UStaticMeshComponent* Body = NewObject<UStaticMeshComponent>(this);
            Body->SetupAttachment(Copy.Rig);
            Body->SetStaticMesh(Static);
            Body->SetRelativeRotation(FRotator(0, RaidStage::ImportYaw, 0));
            Body->RegisterComponent();
            Made.Add(Body);
            Copy.Body = Body;
        }
        else
        {
            // A grey cylinder 0.8 m across and 1.8 m tall, at any scale of the model.
            UProceduralMeshComponent* Body = NewMesh(Copy.Root);
            FillMesh(Body, RaidStage::UnitMesh("shape cylinder"));
            Body->SetRelativeTransform(FTransform(FRotator::ZeroRotator, FVector(0, 0, 90), FVector(0.8, 0.8, 1.8)));
            UMaterialInstanceDynamic* Material = UMaterialInstanceDynamic::Create(LitMaterial, this);
            Material->SetVectorParameterValue(ColorParameter, FLinearColor(0.32f, 0.37f, 0.42f));
            Body->SetMaterial(0, Material);
        }
        if (Copy.Body) Dress(Copy, Found->second);
        Copy.Root->SetVisibility(false, true);
        List.Add(Copy);
    }
    return List[Index];
}

void ARaidStageActor::ApplyNodes(const RaidStage::Stage& Stage)
{
    TSet<USceneComponent*> Shown;
    for (const RaidStage::NodeView& Node : Stage.Current().Nodes)
    {
        FModelCopy& Copy = CopyOf(Stage, ToText(Node.Model), Node.Copy);
        const bool bVisible = Node.Visible && !Node.Hidden;
        Copy.Root->SetVisibility(bVisible, true);
        if (bVisible) Shown.Add(Copy.Root);
        if (!Node.Visible) continue;
        ApplyLook(Copy, Node);
        ApplyShine(Copy, Stage, Node.Model);
        // The root's visibility reaches the body too.
        if (Copy.bFadeHides && Copy.Body) Copy.Body->SetVisibility(false);
        Copy.Root->SetWorldLocationAndRotation(ToVector(Node.Location), ToRotator(Node.Rotation));
        Copy.Rig->SetRelativeLocation(FVector(0, 0, Node.Lift));
        Copy.Rig->SetRelativeScale3D(FVector(Node.Scale));
        URaidStagePoseInstance* Pose = Copy.Skeletal ? Cast<URaidStagePoseInstance>(Copy.Skeletal->GetAnimInstance()) : nullptr;
        if (!Pose) continue;
        // Every sample in layer order, each blended per bone over the pose before it.
        const auto Found = Stage.Models().find(Node.Model);
        const FBakedAssets::FModel* Source = BakedOf(*Models).Model(ToText(Node.Asset));
        TArray<FRaidPoseLayer> Sampled;
        for (const RaidStage::PoseSample& Sample : Node.Pose)
        {
            FRaidPoseLayer Layer;
            Layer.Sequence = BakedOf(*Models).Sequence(Source, ToText(Sample.Take));
            Layer.Seconds = Sample.Seconds;
            Layer.Blend = Sample.Blend;
            if (!Sample.Whole && Found != Stage.Models().end())
            {
                const auto& Regions = Found->second.Regions;
                Layer.Region = static_cast<int32>(std::find(Regions.begin(), Regions.end(), Sample.Region) - Regions.begin());
            }
            if (Layer.Sequence) Sampled.Add(Layer);
        }
        Pose->SetLayers(MoveTemp(Sampled));
        Copy.Skeletal->RefreshBoneTransforms();
    }
    for (TPair<FString, TArray<FModelCopy>>& Entry : Copies)
        for (FModelCopy& Copy : Entry.Value)
            if (Copy.Root && !Shown.Contains(Copy.Root)) Copy.Root->SetVisibility(false, true);
}

UMaterialInstanceDynamic* ARaidStageActor::Plain(const RaidStage::LinearColor& Color, float Glow)
{
    UMaterialInstanceDynamic* Material = UMaterialInstanceDynamic::Create(LitMaterial, this);
    Material->SetVectorParameterValue(ColorParameter, ToColor(Color));
    Material->SetScalarParameterValue(GlowParameter, Glow);
    Made.Add(Material);
    return Material;
}

void ARaidStageActor::Dress(FModelCopy& Copy, const RaidStage::ModelState& Model)
{
    // The importer makes a section of each material, named as the file names it.
    for (const RaidStage::PaintView& Paint : Model.Paints)
    {
        const FRegexPattern Pattern(ToText(Paint.Pattern));
        UMaterialInstanceDynamic* Material = nullptr;
        const TArray<FName> Slots = Copy.Body->GetMaterialSlotNames();
        for (int32 Slot = 0; Slot < Slots.Num(); ++Slot)
        {
            FRegexMatcher Matcher(Pattern, Slots[Slot].ToString());
            if (!Matcher.FindNext()) continue;
            if (!Material) Material = Plain(Paint.Color, Paint.Glow);
            Copy.Body->SetMaterial(Slot, Material);
        }
    }
    // Parts hang on bones, which only a skinned body has.
    if (!Copy.Skeletal) return;
    for (int32 Index = 0; Index < static_cast<int32>(Model.Parts.size()); ++Index)
    {
        const RaidStage::PartView& Part = Model.Parts[static_cast<std::size_t>(Index)];
        const FName Bone = FindBone(*Copy.Skeletal, Part.Bone);
        if (Bone.IsNone()) continue;
        UProceduralMeshComponent* Mesh = NewObject<UProceduralMeshComponent>(this);
        Mesh->SetupAttachment(Copy.Skeletal, Bone);
        Mesh->SetRelativeTransform(FTransform(ToRotator(Part.Rotation), ToVector(Part.Location), ToVector(Part.Scale)));
        Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        Mesh->RegisterComponent();
        Made.Add(Mesh);
        FillMesh(Mesh, RaidStage::UnitMesh(Part.Mesh));
        UMaterialInstanceDynamic* Surface = Plain(Part.Color, Part.Glow);
        Mesh->SetMaterial(0, Surface);
        if (Part.Metal) Copy.Metals.Add({Surface, Index});
    }
}

void ARaidStageActor::ApplyShine(FModelCopy& Copy, const RaidStage::Stage& Stage, const std::string& Model)
{
    const auto Found = Stage.Models().find(Model);
    if (Copy.Metals.IsEmpty() || Found == Stage.Models().end()) return;
    // The lit material adds a classic highlight of the sun, as the browser drivers' specular term
    // does: Babylon's lights shine white at their intensity, which the sun is drawn with as lux,
    // and a lit surface reads lux over pi.
    const RaidStage::LightView& Daylight = Stage.Environment().Sun;
    const float Light = Daylight.Enabled ? Daylight.Intensity * LuxPerIntensity / UE_PI : 0.f;
    const FVector Toward = -ToVector(Daylight.Direction).GetSafeNormal();
    const std::string& Metals = Stage.Options().metals;
    const FString Key = ToText(Metals) + FString::Printf(TEXT("|%g|%g %g %g"), Light, Toward.X, Toward.Y, Toward.Z);
    if (Key == Copy.Shine) return;
    Copy.Shine = Key;
    for (const TPair<UMaterialInstanceDynamic*, int32>& Metal : Copy.Metals)
    {
        const RaidStage::PartView& Part = Found->second.Parts[static_cast<std::size_t>(Metal.Value)];
        Metal.Key->SetVectorParameterValue(ShineParameter, ToColor(RaidStage::PartShine(Part, Metals)));
        Metal.Key->SetScalarParameterValue(ShinePowerParameter, Part.Power);
        Metal.Key->SetVectorParameterValue(SunDirectionParameter, FLinearColor(Toward.X, Toward.Y, Toward.Z, 0));
        Metal.Key->SetVectorParameterValue(SunLightParameter, FLinearColor(Light, Light, Light, 1));
    }
}

UMaterialInstanceDynamic* ARaidStageActor::MakeLook(UMaterialInterface* Parent)
{
    UMaterialInstanceDynamic* Look = Parent ? UMaterialInstanceDynamic::Create(Parent, this) : nullptr;
    if (Look) Made.Add(Look);
    return Look;
}

void ARaidStageActor::ApplyLook(FModelCopy& Copy, const RaidStage::NodeView& Node)
{
    if (!Copy.Body) return;
    const RaidStage::LinearColor Tint = Node.Tinted ? Node.Tint : RaidStage::LinearColor{1, 1, 1, 1};
    const FString Look = FString::Printf(TEXT("%g %g %g|%g|%g %g %g %g|%g %g"), Tint.R, Tint.G, Tint.B, Node.Opacity, Node.Flash.R, Node.Flash.G,
                                         Node.Flash.B, Node.FlashAmount, Node.TextureOffset.U, Node.TextureOffset.V);
    if (Look == Copy.Look) return;
    Copy.Look = Look;
    if (Copy.Surfaces.IsEmpty())
    {
        // The surfaces as the file has them, read once.
        for (int32 Slot = 0; Slot < Copy.Body->GetNumMaterials(); ++Slot)
        {
            FSurface Surface;
            Surface.Original = Copy.Body->GetMaterial(Slot);
            if (Surface.Original)
            {
                Surface.Original->GetVectorParameterValue(FHashedMaterialParameterInfo(BaseColorFactor), Surface.Base);
                TArray<FMaterialParameterInfo> Infos;
                TArray<FGuid> Ids;
                Surface.Original->GetAllVectorParameterInfo(Infos, Ids);
                for (const FMaterialParameterInfo& Info : Infos)
                {
                    FLinearColor Value;
                    if (Info.Name.ToString().EndsWith(TEXT("_OffsetScale")) && Surface.Original->GetVectorParameterValue(Info, Value))
                        Surface.Offsets.Add({Info.Name, Value});
                }
            }
            Copy.Surfaces.Add(MoveTemp(Surface));
        }
    }
    const bool bTinted = Node.Tinted || Node.TextureOffset.U != 0 || Node.TextureOffset.V != 0;
    const bool bFaded = Node.Opacity < 1;
    Copy.bFadeHides = false;
    for (int32 Slot = 0; Slot < Copy.Surfaces.Num(); ++Slot)
    {
        FSurface& Surface = Copy.Surfaces[Slot];
        UMaterialInterface* Shown = Surface.Original;
        if (Surface.Original && bFaded && !Surface.Faded && !Surface.bTriedFade)
        {
            // A see-through body: the glTF importer's translucent parent with this surface's values.
            Surface.bTriedFade = true;
            UMaterialInstance* Instance = Cast<UMaterialInstance>(Surface.Original);
            const FString Parent = Instance && Instance->Parent ? Instance->Parent->GetPathName() : FString();
            if (Parent.StartsWith(TEXT("/InterchangeAssets/gltf/MaterialInstances/MI_Default_")))
            {
                const FString Blend = Parent.Replace(TEXT("_Opaque"), TEXT("_Blend")).Replace(TEXT("_Mask"), TEXT("_Blend"));
                if ((Surface.Faded = MakeLook(LoadObject<UMaterialInterface>(nullptr, *Blend))))
                    Surface.Faded->CopyParameterOverrides(Instance);
            }
        }
        UMaterialInstanceDynamic* Changed = nullptr;
        if (bFaded) Changed = Surface.Faded;
        else if (bTinted && Surface.Original) Changed = Surface.Solid ? Surface.Solid : (Surface.Solid = MakeLook(Surface.Original));
        // A surface that cannot fade hides the body below about a third.
        if (bFaded && !Changed) Copy.bFadeHides = Copy.bFadeHides || Node.Opacity < 0.35f;
        if (Changed)
        {
            Changed->SetVectorParameterValue(BaseColorFactor, FLinearColor(Surface.Base.R * Tint.R, Surface.Base.G * Tint.G, Surface.Base.B * Tint.B,
                                                                           Surface.Base.A * Node.Opacity));
            for (const TPair<FName, FLinearColor>& Offset : Surface.Offsets)
                Changed->SetVectorParameterValue(Offset.Key, FLinearColor(Offset.Value.R + Node.TextureOffset.U, Offset.Value.G + Node.TextureOffset.V,
                                                                          Offset.Value.B, Offset.Value.A));
            Shown = Changed;
        }
        if (Shown && Copy.Body->GetMaterial(Slot) != Shown) Copy.Body->SetMaterial(Slot, Shown);
    }
    // A flash covers the body with its colour, as Babylon's overlay does.
    if (Node.FlashAmount > 0 && FlashMaterial)
    {
        if (!Copy.Flash) Copy.Flash = MakeLook(FlashMaterial);
        Copy.Flash->SetVectorParameterValue(ColorParameter, FLinearColor(Node.Flash.R, Node.Flash.G, Node.Flash.B, Node.FlashAmount));
        if (Copy.Body->GetOverlayMaterial() != Copy.Flash) Copy.Body->SetOverlayMaterial(Copy.Flash);
    }
    else if (Copy.Body->GetOverlayMaterial())
        Copy.Body->SetOverlayMaterial(nullptr);
}

USkeletalMeshComponent* ARaidStageActor::FindSkeletal(int32 Node) const
{
    if (!Applied) return nullptr;
    for (const RaidStage::NodeView& Shown : Applied->Current().Nodes)
    {
        if (Shown.Id != Node || !Shown.Visible) continue;
        const TArray<FModelCopy>* List = Copies.Find(ToText(Shown.Model));
        return List && List->IsValidIndex(Shown.Copy) ? (*List)[Shown.Copy].Skeletal : nullptr;
    }
    return nullptr;
}

UMaterialInterface* ARaidStageActor::MaterialFor(const RaidStage::DrawItem& Item) const
{
    if (Item.Surface == RaidStage::SurfaceKind::Lit) return LitMaterial;
    if (Item.Surface == RaidStage::SurfaceKind::Shell) return ShellMaterial;
    return Item.Blend == RaidStage::BlendMode::Additive ? AdditiveMaterial : InkMaterial;
}

ARaidStageActor::FSlot& ARaidStageActor::Take(const RaidStage::DrawItem& Item)
{
    // Items share a pool when they share a mesh and a material.
    const FString Key = ToText(Item.Kind + "|" + Item.Mesh) + FString::Printf(TEXT("|%d|%d"), static_cast<int32>(Item.Surface), static_cast<int32>(Item.Blend));
    FPool& Pool = Pools.FindOrAdd(Key);
    if (Pool.Used == Pool.Slots.Num())
    {
        FSlot Slot;
        Slot.Mesh = NewMesh(Origin);
        if (!Item.Mesh.empty()) FillMesh(Slot.Mesh, RaidStage::UnitMesh(Item.Mesh));
        Slot.Material = UMaterialInstanceDynamic::Create(MaterialFor(Item), this);
        Slot.Mesh->SetMaterial(0, Slot.Material);
        Pool.Slots.Add(Slot);
    }
    return Pool.Slots[Pool.Used++];
}

UTexture2D* ARaidStageActor::ShapeMask(const RaidStage::DrawItem& Item)
{
    const FString Key = FString::Printf(TEXT("%d/"), static_cast<int32>(Item.MaskOf)) + ToText(Item.Mask) + FString::Printf(TEXT("/%g"), Item.MaskRoughness);
    if (const TObjectPtr<UTexture2D>* Found = Masks.Find(Key)) return *Found;
    int32 Width = 0, Height = 0;
    std::vector<std::uint8_t> Values;
    // A light mask stops at its edges; a brush repeats along its stroke and a skin around its shape.
    const bool bWraps = Item.MaskOf != RaidStage::MaskKind::Light;
    if (!bWraps)
    {
        RaidStage::LightMask Drawn = RaidStage::MakeLightMask(Item.Mask, Item.MaskRoughness);
        Width = Height = Drawn.Size;
        Values = std::move(Drawn.Alpha);
    }
    else
    {
        RaidStage::WrapMask Drawn = Item.MaskOf == RaidStage::MaskKind::Brush ? RaidStage::MakeBrushMask(Item.MaskRoughness) : RaidStage::MakeBarrierMask(Item.Mask);
        Width = Drawn.Width;
        Height = Drawn.Height;
        Values = std::move(Drawn.Alpha);
    }
    UTexture2D* Texture = nullptr;
    if (Width > 0 && Height > 0 && Values.size() == static_cast<std::size_t>(Width * Height))
    {
        // White, with how much shows in alpha; each smaller level averages the one above, as the
        // browser drivers' mipmaps do, so a small or distant mark does not shimmer.
        TArray<uint8> Alpha(Values.data(), static_cast<int32>(Values.size()));
        const auto Pixels = [](const TArray<uint8>& Level) {
            TArray<uint8> Bytes;
            Bytes.Reserve(Level.Num() * 4);
            for (const uint8 Value : Level) Bytes.Append({255, 255, 255, Value});
            return Bytes;
        };
        Texture = UTexture2D::CreateTransient(Width, Height, PF_B8G8R8A8, NAME_None, Pixels(Alpha));
        if (Texture)
        {
            FTexturePlatformData* Data = Texture->GetPlatformData();
            while (Width > 1 || Height > 1)
            {
                const int32 HalfWidth = FMath::Max(1, Width / 2), HalfHeight = FMath::Max(1, Height / 2);
                const int32 StepX = Width > 1 ? 1 : 0, StepY = Height > 1 ? Width : 0;
                TArray<uint8> Smaller;
                Smaller.SetNumUninitialized(HalfWidth * HalfHeight);
                for (int32 Y = 0; Y < HalfHeight; ++Y)
                    for (int32 X = 0; X < HalfWidth; ++X)
                    {
                        const int32 At = (Height > 1 ? 2 * Y : Y) * Width + (Width > 1 ? 2 * X : X);
                        Smaller[Y * HalfWidth + X] = static_cast<uint8>((Alpha[At] + Alpha[At + StepX] + Alpha[At + StepY] + Alpha[At + StepX + StepY] + 2) / 4);
                    }
                const TArray<uint8> Bytes = Pixels(Smaller);
                FTexture2DMipMap* Mip = new FTexture2DMipMap(HalfWidth, HalfHeight, 1);
                Data->Mips.Add(Mip);
                Mip->BulkData.Lock(LOCK_READ_WRITE);
                FMemory::Memcpy(Mip->BulkData.Realloc(Bytes.Num()), Bytes.GetData(), Bytes.Num());
                Mip->BulkData.Unlock();
                Alpha = MoveTemp(Smaller);
                Width = HalfWidth;
                Height = HalfHeight;
            }
            Texture->AddressX = bWraps ? TA_Wrap : TA_Clamp;
            Texture->AddressY = TA_Clamp;
            Texture->Filter = TF_Trilinear;
            Texture->UpdateResource();
        }
    }
    Masks.Add(Key, Texture);
    return Texture;
}

void ARaidStageActor::ApplyShape(FSlot& Slot, const RaidStage::DrawItem& Item)
{
    // Only the unlit surfaces are shaped.
    if (Item.Surface == RaidStage::SurfaceKind::Lit) return;
    UTexture* Shape = nullptr;
    float Picture = 0, Luminance = 0;
    if (!Item.Painted.empty())
    {
        // A picture the core painted: drawn without smaller levels, as the browser drivers draw
        // their canvas, and sent again only when it changes.
        const int32 Width = Item.PaintedWidth, Height = Item.PaintedHeight;
        if (!Slot.Painting || Slot.Painting->GetSizeX() != Width || Slot.Painting->GetSizeY() != Height)
        {
            Slot.Painting = UTexture2D::CreateTransient(Width, Height, PF_B8G8R8A8);
            if (Slot.Painting)
            {
                Slot.Painting->AddressX = TA_Clamp;
                Slot.Painting->AddressY = TA_Clamp;
                Slot.Painting->Filter = TF_Bilinear;
                Slot.Painting->UpdateResource();
                Made.Add(Slot.Painting);
            }
            Slot.Painted.Empty();
        }
        const FString Built = ToText(Item.Built);
        if (Slot.Painting && Slot.Painted != Built && Item.Painted.size() == static_cast<std::size_t>(Width * Height * 4))
        {
            uint8* Bytes = new uint8[Item.Painted.size()];
            for (std::size_t At = 0; At < Item.Painted.size(); At += 4)
            {
                Bytes[At] = Item.Painted[At + 2];
                Bytes[At + 1] = Item.Painted[At + 1];
                Bytes[At + 2] = Item.Painted[At];
                Bytes[At + 3] = Item.Painted[At + 3];
            }
            const FUpdateTextureRegion2D* Region = new FUpdateTextureRegion2D(0, 0, 0, 0, Width, Height);
            Slot.Painting->UpdateTextureRegions(0, 1, Region, Width * 4, 4, Bytes, [](uint8* Data, const FUpdateTextureRegion2D* Regions) {
                delete[] Data;
                delete Regions;
            });
            Slot.Painted = Built;
        }
        Shape = Slot.Painting;
        Picture = 1.f;
    }
    // An ink's image once the bake has it, else its light mask, else nothing.
    else if (const FString* Image = Item.Image.empty() || !Models ? nullptr : BakedOf(*Models).Texture(ToText(Item.Image)))
        if (UTexture2D* Texture = LoadObject<UTexture2D>(nullptr, **Image))
        {
            Shape = Texture;
            Luminance = Item.ImageLuminance ? 1.f : 0.f;
            Picture = 1.f - Luminance;
        }
    if (!Shape && !Item.Mask.empty()) Shape = ShapeMask(Item);
    if (!Shape)
    {
        if (!Unshaped) Unshaped = LoadObject<UTexture>(nullptr, TEXT("/Engine/EngineResources/WhiteSquareTexture.WhiteSquareTexture"));
        Shape = Unshaped;
    }
    if (Slot.Shape == Shape && Slot.Picture == Picture && Slot.Luminance == Luminance) return;
    Slot.Material->SetTextureParameterValue(MaskParameter, Shape);
    Slot.Material->SetScalarParameterValue(PictureParameter, Picture);
    Slot.Material->SetScalarParameterValue(LuminanceParameter, Luminance);
    Slot.Shape = Shape;
    Slot.Picture = Picture;
    Slot.Luminance = Luminance;
}

void ARaidStageActor::ApplyDraws(const RaidStage::Stage& Stage)
{
    for (TPair<FString, FPool>& Entry : Pools) Entry.Value.Used = 0;
    for (const RaidStage::DrawItem& Item : Stage.Current().Draws)
    {
        FSlot& Slot = Take(Item);
        if (Item.Mesh.empty() && (Item.Built.empty() || Slot.Built != ToText(Item.Built)))
        {
            FillMesh(Slot.Mesh, Item.Own);
            Slot.Built = ToText(Item.Built);
        }
        // A shape on a bone takes the bone's space for its place.
        USkeletalMeshComponent* Bone = Item.SocketNode >= 0 ? FindSkeletal(Item.SocketNode) : nullptr;
        USceneComponent* Parent = Bone ? static_cast<USceneComponent*>(Bone) : Origin.Get();
        const FName Socket = Bone ? FindBone(*Bone, Item.SocketBone) : NAME_None;
        if (Slot.Mesh->GetAttachParent() != Parent || Slot.Mesh->GetAttachSocketName() != Socket)
            Slot.Mesh->AttachToComponent(Parent, FAttachmentTransformRules::KeepRelativeTransform, Socket);
        Slot.Mesh->SetRelativeTransform(FTransform(ToRotator(Item.Rotation), ToVector(Item.Location), ToVector(Item.Scale)));
        Slot.Mesh->SetCastShadow(Item.CastShadows);
        Slot.Mesh->SetVisibility(Item.Words.empty());
        Slot.Material->SetVectorParameterValue(ColorParameter, ToColor(Item.Color));
        ApplyShape(Slot, Item);
        // Text faces +X; turn it round to face the camera.
        const FRotator Facing(-Item.Rotation.Pitch, Item.Rotation.Yaw + 180, 0);
        for (int32 Index = 0; Index < static_cast<int32>(Item.Words.size()); ++Index)
        {
            const RaidStage::LabelWords& Words = Item.Words[static_cast<std::size_t>(Index)];
            if (!Slot.Words.IsValidIndex(Index))
            {
                UTextRenderComponent* Text = NewObject<UTextRenderComponent>(this);
                Text->SetupAttachment(Origin);
                Text->SetHorizontalAlignment(EHTA_Left);
                Text->SetVerticalAlignment(EVRTA_TextCenter);
                if (LabelFont) Text->SetFont(LabelFont);
                if (!Slot.Lettering && LabelMaterial)
                {
                    Slot.Lettering = UMaterialInstanceDynamic::Create(LabelMaterial, this);
                    Made.Add(Slot.Lettering);
                }
                if (Slot.Lettering) Text->SetTextMaterial(Slot.Lettering);
                Text->RegisterComponent();
                Made.Add(Text);
                Slot.Words.Add(Text);
            }
            UTextRenderComponent* Text = Slot.Words[Index];
            Text->SetVisibility(true);
            Text->SetText(FText::FromString(ToText(Words.Text)));
            // Vertex colours reach the material as they are: linear bytes, not sRGB ones.
            Text->SetTextRenderColor(ToColor(Words.Color).ToFColor(false));
            Text->SetWorldSize(static_cast<float>(Words.Height * LetterCell));
            Text->SetWorldLocationAndRotation(ToVector(Words.Location), Facing);
        }
        if (Slot.Lettering && !Item.Words.empty())
        {
            Slot.Lettering->SetVectorParameterValue(OutlineParameter, ToColor(Item.Outline));
            Slot.Lettering->SetScalarParameterValue(ReachParameter, Item.Outlined ? Item.OutlineWidth * ReachPerLetter : 0.f);
        }
        for (int32 Index = static_cast<int32>(Item.Words.size()); Index < Slot.Words.Num(); ++Index) Slot.Words[Index]->SetVisibility(false);
    }
    // Hide what this frame did not draw.
    for (TPair<FString, FPool>& Entry : Pools)
        for (int32 Index = Entry.Value.Used; Index < Entry.Value.Slots.Num(); ++Index)
        {
            FSlot& Slot = Entry.Value.Slots[Index];
            Slot.Mesh->SetVisibility(false);
            for (UTextRenderComponent* Text : Slot.Words) Text->SetVisibility(false);
        }
    for (int32 Index = 0; Index < StaticRoots.Num() && Index < static_cast<int32>(Stage.Statics().size()); ++Index)
        StaticRoots[Index]->SetRelativeLocation(ToVector(Stage.Statics()[static_cast<std::size_t>(Index)].Offset));
}
