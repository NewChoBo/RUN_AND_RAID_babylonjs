#pragma once

#include <cstdint>
#include <map>
#include <memory>
#include <string>
#include <vector>

#include "StageContract.h"

/**
 * The engine contract's stage without Unreal: it reads the bridge's messages, keeps the stage, its
 * models and statics, and turns each frame into a scene in Unreal's space that the plugin copies
 * onto components (RaidStageActor.cpp). Everything that can be decided without engine objects is
 * decided here, so the conformance harness (tools/engine/unreal-conformance.mjs) tests it with a
 * plain C++ compiler. No exceptions, RTTI or engine macros, as Unreal modules build.
 *
 * Space. The game has +X right, +Y up, +Z forward in metres; Unreal has +X forward, +Y right,
 * +Z up in centimetres. A game point (x, y, z) is the Unreal point (100 z, 100 x, 100 y). That is a
 * cyclic swap of the axes, a rotation: both spaces are left-handed, so lengths, angles and cross
 * products carry over. Yaw turns forward toward right in both, so it keeps its sign; the game's
 * pitch tips the top forward and its roll lifts the right side, which Unreal's pitch and roll do
 * the other way round, so they change sign. Unreal takes a triangle as front-facing when its
 * corners run counter-clockwise as seen, where Unity takes clockwise: the core writes every
 * triangle in that order and gives normals that point out of the front.
 */
namespace RaidStage
{
/** Centimetres in a metre. */
inline constexpr double UnitsPerMetre = 100.0;
/**
 * The yaw in degrees that turns an imported model to face the game's way. Unreal's glTF importer
 * takes a file's (x, y, z) to (x, z, y), so its front (+Z) faces Unreal's +Y; the game, as Babylon
 * and Unity read a file, faces it along its own +Z, Unreal's +X.
 */
inline constexpr double ImportYaw = -90.0;

struct UeVector
{
    double X = 0, Y = 0, Z = 0;
};

/** Degrees, as FRotator. */
struct UeRotator
{
    double Pitch = 0, Yaw = 0, Roll = 0;
};

/** Linear colour, as FLinearColor. */
struct LinearColor
{
    float R = 1, G = 1, B = 1, A = 1;
};

struct TexCoord
{
    float U = 0, V = 0;
};

// Space and colour.

/** A game point in metres as an Unreal point in centimetres. */
UeVector ToUePoint(const Contract::Vec3& point);
/** A game direction or extent as Unreal's, unscaled. */
UeVector ToUeAxes(double x, double y, double z);
/** Per-axis scale of a game size (x, y, z) on Unreal's axes. */
UeVector ToUeScale(const Contract::Vec3& size);
Contract::Vec3 FromUePoint(const UeVector& point);
/** A node's or shape's turn: roll, then pitch, then yaw, as the game applies them. */
UeRotator ToUeRotator(double yaw, double pitch = 0, double roll = 0);
/** The rotator that turns Unreal's +X to `direction`, with no roll. */
UeRotator LookRotator(const UeVector& direction);
/** The rotator that turns Unreal's +Z to `direction`. */
UeRotator UpRotator(const UeVector& direction);
/** `vector` turned by `rotator` as FRotationMatrix turns it. */
UeVector RotateUe(const UeRotator& rotator, const UeVector& vector);
/** `vector` turned as the game turns a node: Unity's Quaternion.Euler(pitch, yaw, roll). */
Contract::Vec3 RotateGame(double yaw, double pitch, double roll, const Contract::Vec3& vector);
/** Unreal's horizontal field of view in degrees from the contract's vertical one in radians. */
double HorizontalFov(double verticalRadians, double aspect);

/**
 * A point in a bone's own space as the contract gives it (the glTF node's space, in metres) in the
 * space of the bone Unreal's glTF importer made: glTF's (x, y, z) is Unreal's (x, z, y), in
 * centimetres. That swap is a mirror, as glTF is right-handed and Unreal left-handed.
 */
UeVector ToUeBonePoint(const Contract::Vec3& point);
/**
 * The turn of a shape hung on a bone (yaw, then pitch, then roll in the bone's glTF space) as a
 * rotator in the imported bone's space. The mirror between the spaces cannot be a turn; every unit
 * shape is symmetric about its middle, so the rotator turns the shape's axes onto the mirrored
 * ones, up to the sign of one axis.
 */
UeRotator ToUeBoneRotator(double yaw, double pitch, double roll);

/** An sRGB hex colour (#rgb, #rgba, #rrggbb, #rrggbbaa) as linear. White when it cannot be read. */
LinearColor HexColor(const std::string& hex, float alpha = 1);
float SrgbToLinear(float value);

/**
 * A light mask of packages/engine-core/src/runtime/light-mask.ts: a white square image of side
 * `Size` whose `Alpha` (row by row, row 0 at the mask's v = -1, its foot) is how much shows.
 * Empty for a pattern this build does not know.
 */
struct LightMask
{
    int Size = 0;
    std::vector<std::uint8_t> Alpha;
};
/** A roughness from 0 to 1 in quarters, as masks are baked (`lightRoughnessLevel`). */
float LightRoughnessLevel(float roughness);
LightMask MakeLightMask(const std::string& pattern, float roughness);

/**
 * A mask that repeats across U and stops at its V edges: `Width` × `Height` alpha bytes of a white
 * image, row by row from V = 0. The dry brush of packages/engine-core/src/runtime/brush-mask.ts
 * runs along U with V across the stroke; a barrier's skin (barrier-mask.ts) runs around the shape
 * with V from its foot to its crown. Empty for a surface this build does not know.
 */
struct WrapMask
{
    int Width = 0, Height = 0;
    std::vector<std::uint8_t> Alpha;
};
WrapMask MakeBrushMask(float roughness);
WrapMask MakeBarrierMask(const std::string& surface);

// Assets.

/**
 * The name a baked file is kept under: its path below the app's `public` folder, such as
 * `assets/monsters/green-blob.glb`, read from a model's or ground's address as the page and Unity
 * read it (`bakedAssetKey` in packages/engine-core/src/runtime/stage-requirements.ts). Empty for a
 * file from anywhere else, such as a player's own model, which no bake carries.
 */
std::string BakedKey(const std::string& url);

// Meshes.

struct MeshData
{
    std::vector<UeVector> Positions;
    /** Out of the front of each face, or empty for an unlit mesh. */
    std::vector<UeVector> Normals;
    std::vector<TexCoord> Coords;
    /** Linear colour per vertex, or empty for white. */
    std::vector<LinearColor> Colors;
    /** Three corners per triangle, counter-clockwise as seen from the front. */
    std::vector<std::int32_t> Triangles;
};

/**
 * A mesh the plugin builds once and shares: "shape box|sphere|cylinder|cone|dome|octahedron",
 * "disc" (radius 1 m on the ground), "soft disc" (the same, fading to its rim), "ground square"
 * (side 2 m), "screen square" and "soft square" (side 1 m, facing -X), "rock" and "block"
 * (half extent 1 m), and "shape <name> skin", the shape with U once around its upright axis and V
 * from its foot (0) to its crown (1). Sizes are at a scale of 1, in centimetres. Empty for an
 * unknown key.
 */
const MeshData& UnitMesh(const std::string& key);
/** The keys UnitMesh knows. */
const std::vector<std::string>& UnitMeshKeys();

// The scene the plugin copies onto components.

enum class BlendMode : std::uint8_t
{
    Opaque,
    Translucent,
    Additive,
};

/** Which of the plugin's materials draws an item. */
enum class SurfaceKind : std::uint8_t
{
    /** Shaded by the stage lights. */
    Lit,
    /** Unlit colour: the inks of every light draw. */
    Ink,
    /** Brightest at the outline (`ShapeDraw.surface` 'shell'). */
    Shell,
};

/** Which mask `DrawItem::Mask` names. */
enum class MaskKind : std::uint8_t
{
    /** A light pattern (`MakeLightMask`). */
    Light,
    /** The dry brush (`MakeBrushMask`) at the item's roughness level. */
    Brush,
    /** A barrier's skin (`MakeBarrierMask`). */
    Skin,
};

/** One line of a label's words of one colour. */
struct LabelWords
{
    std::string Text;
    LinearColor Color;
    /** The middle of the left edge of the words. */
    UeVector Location;
    /** The letters' size (their em) in centimetres. */
    double Height = 0;
};

/**
 * One thing a frame draws. It is either a shared unit mesh placed by its transform, or a mesh of
 * its own (`Own`), whose positions are in the item's space: world space when the transform is
 * the identity, or the space of a face that turns to the camera.
 */
struct DrawItem
{
    /** The wire list it came from: "rings", "discs", ... */
    std::string Kind;
    /** A UnitMesh key, or empty when the item has its own mesh. */
    std::string Mesh;
    MeshData Own;
    /** Changes when `Own` or `Painted` changes, so the plugin rebuilds a mesh or a picture only then. */
    std::string Built;
    UeVector Location;
    UeRotator Rotation;
    UeVector Scale{1, 1, 1};
    LinearColor Color;
    BlendMode Blend = BlendMode::Translucent;
    SurfaceKind Surface = SurfaceKind::Ink;
    bool TwoSided = true;
    bool CastShadows = false;
    /**
     * The mask that shapes the item, and its roughness level: a light pattern for a sprite or a
     * patterned disc, whose UVs span it with V = 0 at its foot; "brush" for a brushed ring or a
     * trail, along U; a barrier surface for a shape's skin, around U. Empty for none.
     */
    std::string Mask;
    MaskKind MaskOf = MaskKind::Light;
    float MaskRoughness = 0;
    /**
     * The baked image (`BakedKey`) that shapes the item in place of its mask when the engine has it:
     * through its brightness when `ImageLuminance`, or as a picture tinted by the item's colour.
     */
    std::string Image;
    bool ImageLuminance = false;
    /**
     * A picture the core painted for the item (a bar's meter): RGBA bytes, sRGB, row by row from
     * the foot up as the mesh's V runs. It changes only when `Built` does. Empty for none.
     */
    std::vector<std::uint8_t> Painted;
    int PaintedWidth = 0, PaintedHeight = 0;
    /** A shape hung on a bone: `Location` and `Rotation` are in the bone's space. */
    std::int32_t SocketNode = -1;
    std::string SocketBone;
    /** A label's words, one entry per run of one colour. */
    std::vector<LabelWords> Words;
    /** A label's outline colour, when it has one, and its width each side as a share of the letters' size. */
    bool Outlined = false;
    LinearColor Outline;
    float OutlineWidth = 0;
};

/**
 * A clip a node shows on a region of its bones. `Weight` is its share of the region's pose, the
 * rest being the other samples and the bind pose; `Blend` is the same sample as a layer laid over
 * the samples before it in order, which a pose blended one sample at a time uses.
 */
struct PoseSample
{
    std::string Take;
    /** A mask by name, or "" for the bones no mask names; every bone when `Whole`. */
    std::string Region;
    bool Whole = false;
    float Seconds = 0;
    float Weight = 0;
    float Blend = 0;
};

struct NodeView
{
    std::int32_t Id = 0;
    std::string Model;
    /** The asset the model names. Empty when the plugin draws the stand-in cylinder. */
    std::string Asset;
    bool Visible = false;
    UeVector Location;
    UeRotator Rotation;
    /** The model's scale and the lift that sets its feet on its origin, in centimetres. */
    double Scale = 1;
    double Lift = 0;
    bool Posed = false;
    std::vector<PoseSample> Pose;
    /** The tint in linear light, multiplied into the surfaces' base colours. */
    LinearColor Tint;
    bool Tinted = false;
    /** How much of the body shows, 0 to 1; a body that shows nothing is hidden. */
    float Opacity = 1;
    bool Hidden = false;
    /** The colour the body is painted toward, in linear light, and by how much (0 to 1). */
    LinearColor Flash;
    float FlashAmount = 0;
    /** Added to the texture coordinates of every texture of the model's surfaces. */
    TexCoord TextureOffset;
    /** The copy of the model the node uses; a copy freed by a node that left is used again. */
    std::int32_t Copy = 0;
};

/** One mesh of a static. */
struct StaticPart
{
    std::string Mesh;
    MeshData Own;
    UeVector Location;
    UeRotator Rotation;
    UeVector Scale{1, 1, 1};
    LinearColor Color;
    bool VertexColors = false;
    bool CastShadows = false;
    bool ReceiveShadows = false;
    /** An image the project keeps under the asset's name, or empty. */
    std::string TextureAsset;
};

struct StaticView
{
    std::string Id;
    std::vector<StaticPart> Parts;
    /** Where the frame moved the static to. */
    UeVector Offset;
};

struct LightView
{
    bool Enabled = false;
    /** The direction the light travels in. */
    UeVector Direction;
    LinearColor Color;
    float Intensity = 0;
};

struct EnvironmentView
{
    LinearColor Background;
    LightView Sun, Rim;
    LinearColor FillSky, FillGround;
    bool Shadows = false;
    float ShadowDarkness = 1;
    bool Fog = false;
    LinearColor FogColor;
    /** Fog distances in centimetres; a frame can move them. */
    double FogStart = 0, FogEnd = 0;
    /**
     * The grade of the chosen strength (`LightLevels`): exposure and contrast as multipliers,
     * saturation as one (-100 to 100 becomes 0 to 2), each 1 when grading is off. Bloom and
     * vignette weights, 0 when post-processing is off. Without tone mapping the frame is clipped.
     */
    float Exposure = 1, Contrast = 1, Saturation = 1;
    float Bloom = 0, Vignette = 0;
    bool ToneMapping = false;
    bool Antialiasing = true;
};

struct CameraView
{
    UeVector Location;
    UeRotator Rotation;
    /** The contract's vertical field of view in radians; see HorizontalFov. */
    double VerticalFov = 0;
    double Near = 0, Far = 0;
};

/** What a frame shows, in Unreal's space. */
struct Scene
{
    CameraView Camera;
    std::vector<NodeView> Nodes;
    std::vector<DrawItem> Draws;
    /** Draws by wire list name, for checks. */
    std::map<std::string, int> Counts;
    double FogStart = 0, FogEnd = 0;
    int Frame = 0;
};

// What the plugin tells the core.

/** What the project has for a model's asset. */
struct ModelAsset
{
    /** Clip names with their length in seconds. */
    std::vector<Contract::Clip> Clips;
    /** The model's box at a scale of 1, in Unreal centimetres, as imported: before ImportYaw and the lift. */
    UeVector Min, Max;
};

class IModelSource
{
public:
    virtual ~IModelSource() = default;
    /** Asset names the project has, for `Hello`. */
    virtual std::vector<std::string> Assets() const = 0;
    /** False when the project has no such asset: the stage shows a stand-in. */
    virtual bool Describe(const std::string& asset, ModelAsset& out) const = 0;
    /**
     * The vertices of an asset's skin bound to one bone alone (a strongest weight of at least
     * 0.99), in that bone's space as imported, for `ModelSpec.edges`. False when the asset has no
     * such bone or the project cannot read its skin.
     */
    virtual bool BoundVertices(const std::string& asset, const std::string& bone, std::vector<UeVector>& out) const = 0;
};

class IPoseSource
{
public:
    virtual ~IPoseSource() = default;
    /** A point in the space of a bone of a node's model as posed now, in world space. */
    virtual bool BonePoint(std::int32_t node, const std::string& bone, const UeVector& local, UeVector& out) const = 0;
};

/**
 * A solid part a model carries on a bone (`ModelSpec.parts`): a lit unit shape whose place, turn
 * and size are in the bone's imported space, as a shape hung on a bone is.
 */
struct PartView
{
    std::string Bone;
    /** A UnitMesh key. */
    std::string Mesh;
    UeVector Location;
    UeRotator Rotation;
    UeVector Scale{1, 1, 1};
    LinearColor Color;
    /** The share of its colour it gives off as its own light. */
    float Glow = 0;
    /** A metal part's highlight colour (linear) and how narrow it is (`ModelPart.metal`). */
    bool Metal = false;
    LinearColor Specular{0, 0, 0, 1};
    float Power = 0;
};

/**
 * The highlight a part shows under a metals setting (`RenderOptions.metals`), as the browser
 * drivers' classic specular term gives it: its specular colour at the setting's share, black for a
 * matte part or the `plain` setting. It narrows with `PartView::Power`.
 */
LinearColor PartShine(const PartView& part, const std::string& metals);

/** One plain lit colour for the surfaces of a model whose mesh name `Pattern` finds (`ModelSpec.paints`). */
struct PaintView
{
    std::string Pattern;
    LinearColor Color;
    float Glow = 0;
};

/** What the stage knows of one model of the stage. */
struct ModelState
{
    Contract::Model Spec;
    /** The spec as JSON: a model asked for again with the same spec is kept. */
    std::string Key;
    bool StandIn = false;
    /** Clip names a pose layer can use, and the source take each is. */
    std::map<std::string, std::string> TakeOf;
    std::map<std::string, float> Seconds;
    /** "" for the rest of the body, then each mask by name. */
    std::vector<std::string> Regions;
    /** Every copy carries the parts and wears the paints; a stand-in has neither. */
    std::vector<PartView> Parts;
    std::vector<PaintView> Paints;
    double Lift = 0;
    Contract::ModelReport Report;
    /** Copies in use by node id, and the copies free for the next node. */
    std::map<std::int32_t, std::int32_t> CopyOf;
    std::vector<std::int32_t> Free;
    std::int32_t Made = 0;
};

/** The stage: one `Stage` message, its models and the last frame. */
class Stage
{
public:
    explicit Stage(const IModelSource& models);

    /** What this build draws, for the first message: its files and the look features it applies. */
    static Contract::Hello Hello(const IModelSource& models, const std::vector<std::string>& features);

    bool Load(const Contract::Stage& stage, Contract::Report& report, std::string& error);
    bool Prepare(const Contract::Models& asked, Contract::Report& report, std::string& error);
    /** Takes the images a match lists ahead of it, for inks to name. */
    void Warm(const Contract::Warm& warm);
    void SetOptions(const Contract::Options& options);
    /** Camera, nodes, statics and fog of a frame. Draws wait for Draw, after the nodes are posed. */
    void Present(const Contract::Frame& frame);
    /** The draws of the frame last presented. Bones are asked of `pose` when it is given. */
    void Draw(const IPoseSource* pose);
    /**
     * Where the bones the last frame asked for (`Frame.bones`) stand as posed now: each bone's
     * origin and where its unit axes take a point, in game space. A bone `pose` cannot find is left
     * out.
     */
    Contract::Poses Poses(const IPoseSource& pose) const;
    bool AsksBones() const { return !Last.bones.empty(); }

    bool Loaded() const { return Ready; }
    const Scene& Current() const { return Shown; }
    const EnvironmentView& Environment() const { return Lights; }
    const std::vector<StaticView>& Statics() const { return StaticViews; }
    const std::map<std::string, ModelState>& Models() const { return ModelStates; }
    const Contract::Options& Options() const { return Settings; }

private:
    const IModelSource& Assets;
    bool Ready = false;
    Contract::Stage Spec;
    Contract::Options Settings;
    Contract::Frame Last;
    EnvironmentView Lights;
    std::vector<StaticView> StaticViews;
    std::map<std::string, ModelState> ModelStates;
    std::map<std::int32_t, std::string> NodeModels;
    /** The images inks can name, by `TextureSpec.id`, from the stage and its warms. */
    std::map<std::string, Contract::Texture> Images;
    Scene Shown;
    /** The camera of the last frame in game space, for draws that face it. */
    Contract::Vec3 Eye;
    UeVector Right, Up;

    void Light();
    void BuildStatics();
    void PoseNode(const ModelState& model, const Contract::Node& node, NodeView& view) const;
    std::int32_t TakeCopy(ModelState& model, std::int32_t node);
    void GiveCopy(ModelState& model, std::int32_t node);
    void Ring(const Contract::Ring& draw);
    void GroundMark(const Contract::Vec3& center, double radius, double yaw, const Contract::Ink& ink, const char* kind, float scale);
    void Blob(const Contract::Blob& draw);
    void Sector(const Contract::Sector& draw);
    void Polyline(const Contract::Polyline& draw);
    void Shape(const Contract::Shape& draw, const IPoseSource* pose);
    void Sprite(const Contract::Sprite& draw);
    /** Shapes a sprite or a patterned disc by its ink's image or light mask. */
    void Shine(DrawItem& item, const Contract::Ink& ink) const;
    void Beam(const Contract::Beam& draw);
    void Bar(const Contract::Bar& draw);
    void Veil(const Contract::Veil& draw);
    void Trail(const Contract::Trail& draw, const IPoseSource* pose);
    void Label(const Contract::Label& draw);
    DrawItem& Add(const char* kind);
    UeRotator Facing(double roll = 0) const;
};

/**
 * The bridge's envelopes, as Unity's desktop host reads them: one JSON object per line,
 * `{"session": n, "kind": k, "data": json}`. The host opens a session, sends `options`, `stage`,
 * `warm`, `models` and `frame` messages and closes it; the engine answers `hello`, a `report` for
 * each stage, warm and models message in order, and `failed`. Only the newest frame of a pump is
 * drawn.
 */
class Session
{
public:
    explicit Session(const IModelSource& models);

    /** The look features (`GraphicsFeature` names) the plugin applies, for `hello`. */
    void Announce(std::vector<std::string> features) { Features = std::move(features); }
    /** A `hello` envelope outside any session, for a host that asks what the engine draws. */
    std::string Greeting() const;
    /** Queue one envelope. */
    void Receive(const std::string& envelope);
    /** Handle what was queued. True when a frame was presented: pose its nodes, then call Draw. */
    bool Pump();
    /** Draw the frame presented and answer `poses` when it asked for bones. */
    void Draw(const IPoseSource& pose);
    /** Envelopes to send back, oldest first. */
    std::vector<std::string> TakeReplies();

    Stage* Current() { return Open.get(); }
    int ActiveSession() const { return Active; }
    const std::string& Failure() const { return Failed; }

private:
    const IModelSource& Assets;
    std::vector<std::string> Features;
    std::unique_ptr<Stage> Open;
    Contract::Options Settings;
    bool HasSettings = false;
    std::vector<std::string> Queue;
    std::vector<std::string> Replies;
    int Active = 0;
    std::string Failed;

    void Answer(const char* kind, const std::string& data);
    void Fail(const std::string& reason);
    bool PresentFrame(const std::string& json);
    void CloseStage();
};

/** Splits a byte stream into lines, however the bytes arrive. */
class LineReader
{
public:
    void Append(const char* bytes, std::size_t count);
    bool Next(std::string& line);

private:
    std::string Pending;
    std::size_t From = 0;
};

/** The pose layers of a node as samples per region (Unity's StageNode.Pose and Babylon Lite's poseSamples). */
std::vector<PoseSample> PoseSamples(const ModelState& model, const std::vector<Contract::PoseLayer>& layers);
} // namespace RaidStage
