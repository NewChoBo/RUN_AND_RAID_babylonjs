#include "RaidStageActor.h"

#include "Animation/AnimSequence.h"
#include "Camera/CameraComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/ExponentialHeightFogComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Components/TextRenderComponent.h"
#include "Engine/Engine.h"
#include "Engine/Font.h"
#include "Engine/GameViewportClient.h"
#include "Engine/SkeletalMesh.h"
#include "Engine/StaticMesh.h"
#include "Engine/Texture2D.h"
#include "GameFramework/PlayerController.h"
#include "HAL/IConsoleManager.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "ProceduralMeshComponent.h"
#include "RaidStageLink.h"
#include "StageCore.h"
#include "StageJson.h"

namespace
{
FVector ToVector(const RaidStage::UeVector& Value) { return FVector(Value.X, Value.Y, Value.Z); }
FRotator ToRotator(const RaidStage::UeRotator& Value) { return FRotator(Value.Pitch, Value.Yaw, Value.Roll); }
FLinearColor ToColor(const RaidStage::LinearColor& Value) { return FLinearColor(Value.R, Value.G, Value.B, Value.A); }
FString ToText(const std::string& Value) { return FString(UTF8_TO_TCHAR(Value.c_str())); }
std::string ToUtf8(const FString& Value) { return std::string(TCHAR_TO_UTF8(*Value)); }

const FName ColorParameter(TEXT("Color"));
const FName TextureParameter(TEXT("Texture"));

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
        if (USkeletalMesh* Skeletal = LoadObject<USkeletalMesh>(nullptr, *Model->Mesh))
            Box = Skeletal->GetImportedBounds().GetBox();
        else if (UStaticMesh* Static = LoadObject<UStaticMesh>(nullptr, *Model->Mesh))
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

    const FModel* Model(const FString& Key) const { return Models.Find(Key); }
    const FString* Texture(const FString& Key) const { return Textures.Find(Key); }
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
};

const FBakedAssets& BakedOf(const RaidStage::IModelSource& Models) { return static_cast<const FBakedAssets&>(Models); }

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
        // Unity matches a bone with spaces for underscores; importers write either.
        FString Name = ToText(Bone);
        int32 Index = Skeletal->GetBoneIndex(FName(*Name));
        if (Index == INDEX_NONE) Index = Skeletal->GetBoneIndex(FName(*Name.Replace(TEXT(" "), TEXT("_"))));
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
    if (!LitMaterial) LitMaterial = LoadObject<UMaterialInterface>(nullptr, TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"));
    if (!InkMaterial) InkMaterial = LitMaterial;
    if (!AdditiveMaterial) AdditiveMaterial = InkMaterial;
    if (!ShellMaterial) ShellMaterial = InkMaterial;
    if (!LabelFont && !Baked->LabelFont.IsEmpty()) LabelFont = LoadObject<UFont>(nullptr, *Baked->LabelFont);
    // The engine's default font has no Hangul; a runtime font cannot draw text in the world.
    if (LabelFont && LabelFont->FontCacheType != EFontCacheType::Offline) LabelFont = nullptr;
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
    for (const std::string& Reply : Bridge->TakeReplies())
    {
        if (Link) Link->Send(Reply);
        if (Reply.find("\"kind\":\"failed\"") != std::string::npos) UE_LOG(LogTemp, Warning, TEXT("Raid stage: %s"), *ToText(Reply));
    }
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
    Stage->Draw(Poses.Get());
    ApplyDraws(*Stage);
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
    // The grade, bloom and vignette are the camera's post-process settings.
    FPostProcessSettings& Post = View->PostProcessSettings;
    View->PostProcessBlendWeight = 1.f;
    Post.bOverride_AutoExposureBias = true;
    Post.AutoExposureBias = FMath::Log2(FMath::Max(Environment.Exposure, 0.01f));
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
        USkeletalMesh* Skeletal = Source ? LoadObject<USkeletalMesh>(nullptr, *Source->Mesh) : nullptr;
        UStaticMesh* Static = Source && !Skeletal ? LoadObject<UStaticMesh>(nullptr, *Source->Mesh) : nullptr;
        if (Skeletal)
        {
            Copy.Skeletal = NewObject<USkeletalMeshComponent>(this);
            Copy.Skeletal->SetupAttachment(Copy.Rig);
            Copy.Skeletal->SetSkeletalMesh(Skeletal);
            Copy.Skeletal->SetAnimationMode(EAnimationMode::AnimationSingleNode);
            Copy.Skeletal->RegisterComponent();
            Made.Add(Copy.Skeletal);
        }
        else if (Static)
        {
            UStaticMeshComponent* Body = NewObject<UStaticMeshComponent>(this);
            Body->SetupAttachment(Copy.Rig);
            Body->SetStaticMesh(Static);
            Body->RegisterComponent();
            Made.Add(Body);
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
        Copy.Root->SetWorldLocationAndRotation(ToVector(Node.Location), ToRotator(Node.Rotation));
        Copy.Rig->SetRelativeLocation(FVector(0, 0, Node.Lift));
        Copy.Rig->SetRelativeScale3D(FVector(Node.Scale));
        if (!Copy.Skeletal || Node.Pose.empty()) continue;
        // One clip at a time: the full-body sample with the most weight. Layered regions need an
        // animation blueprint that the plugin does not have yet.
        const RaidStage::PoseSample* Best = nullptr;
        for (const RaidStage::PoseSample& Sample : Node.Pose)
            if (!Best || (Sample.Region.empty() && !Best->Region.empty()) ||
                (Sample.Region.empty() == Best->Region.empty() && Sample.Weight > Best->Weight))
                Best = &Sample;
        const FString Take = ToText(Best->Take);
        if (Copy.Take != Take)
        {
            const FBakedAssets::FModel* Source = BakedOf(*Models).Model(ToText(Node.Asset));
            const FString* Clip = Source ? Source->Clips.Find(Take) : nullptr;
            if (UAnimSequence* Sequence = Clip ? LoadObject<UAnimSequence>(nullptr, **Clip) : nullptr)
            {
                Copy.Skeletal->PlayAnimation(Sequence, false);
                Copy.Skeletal->SetPlayRate(0.f);
            }
            Copy.Take = Take;
        }
        Copy.Skeletal->SetPosition(Best->Seconds, false);
        Copy.Skeletal->RefreshBoneTransforms();
    }
    for (TPair<FString, TArray<FModelCopy>>& Entry : Copies)
        for (FModelCopy& Copy : Entry.Value)
            if (Copy.Root && !Shown.Contains(Copy.Root)) Copy.Root->SetVisibility(false, true);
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
        const FName Socket = Bone ? FName(*ToText(Item.SocketBone)) : NAME_None;
        if (Slot.Mesh->GetAttachParent() != Parent || Slot.Mesh->GetAttachSocketName() != Socket)
            Slot.Mesh->AttachToComponent(Parent, FAttachmentTransformRules::KeepRelativeTransform, Socket);
        Slot.Mesh->SetRelativeTransform(FTransform(ToRotator(Item.Rotation), ToVector(Item.Location), ToVector(Item.Scale)));
        Slot.Mesh->SetCastShadow(Item.CastShadows);
        Slot.Mesh->SetVisibility(Item.Words.empty());
        Slot.Material->SetVectorParameterValue(ColorParameter, ToColor(Item.Color));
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
                Text->RegisterComponent();
                Made.Add(Text);
                Slot.Words.Add(Text);
            }
            UTextRenderComponent* Text = Slot.Words[Index];
            Text->SetVisibility(true);
            Text->SetText(FText::FromString(ToText(Words.Text)));
            Text->SetTextRenderColor(ToColor(Words.Color).ToFColor(true));
            Text->SetWorldSize(static_cast<float>(Words.Height * 0.8));
            Text->SetWorldLocationAndRotation(ToVector(Words.Location), Facing);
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
