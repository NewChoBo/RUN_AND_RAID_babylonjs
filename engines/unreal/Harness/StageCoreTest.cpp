// The conformance harness's C++ half. tools/engine/unreal-conformance.mjs writes the bridge
// envelopes of the conformance scenes to a file, builds this program with the plugin's engine-free
// core and runs it. It feeds the envelopes to the core's session as a socket would, records what
// the core made of each frame, checks what C++ alone can check, and writes it all as JSON for the
// script to compare with the TypeScript side.
//
//   StageCoreTest <session.jsonl> <result.json>

#if defined(_WIN32)
#define _CRT_SECURE_NO_WARNINGS
// Unreal builds with Windows headers in reach; their macros must not break the contract.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#endif

#include <cmath>
#include <cstdio>
#include <string>
#include <vector>

#include "StageContractJson.h"
#include "StageCore.h"

using namespace RaidStage;

namespace
{
struct Check
{
    std::string Name;
    bool Ok = true;
    std::string Detail;
};

std::vector<Check> checks;

void Record(const std::string& name, bool ok, const std::string& detail = "")
{
    for (Check& check : checks)
        if (check.Name == name)
        {
            if (!ok && check.Ok)
            {
                check.Ok = false;
                check.Detail = detail;
            }
            return;
        }
    checks.push_back({name, ok, ok ? "" : detail});
}

double Distance(const UeVector& a, const UeVector& b)
{
    return std::sqrt((a.X - b.X) * (a.X - b.X) + (a.Y - b.Y) * (a.Y - b.Y) + (a.Z - b.Z) * (a.Z - b.Z));
}

UeVector Normal(const UeVector& v)
{
    const double length = std::sqrt(v.X * v.X + v.Y * v.Y + v.Z * v.Z);
    return {v.X / length, v.Y / length, v.Z / length};
}

UeVector Sub(const UeVector& a, const UeVector& b) { return {a.X - b.X, a.Y - b.Y, a.Z - b.Z}; }
UeVector CrossUe(const UeVector& a, const UeVector& b)
{
    return {a.Y * b.Z - a.Z * b.Y, a.Z * b.X - a.X * b.Z, a.X * b.Y - a.Y * b.X};
}
double DotUe(const UeVector& a, const UeVector& b) { return a.X * b.X + a.Y * b.Y + a.Z * b.Z; }

std::string Show(const UeVector& v)
{
    char text[96];
    std::snprintf(text, sizeof text, "(%.4f, %.4f, %.4f)", v.X, v.Y, v.Z);
    return text;
}

/** A small generator, so every run checks the same turns. */
struct Random
{
    unsigned State = 12345;
    double Next(double from, double to)
    {
        State = State * 1103515245u + 12345u;
        return from + (to - from) * ((State >> 8) & 0xFFFF) / 65535.0;
    }
};

/**
 * The hammer's skin bound to one bone alone, in the bone's imported space (Unreal centimetres):
 * on wp_bn a haft up the bone's glTF Y (Unreal Z) under a head whose top face has four corners
 * level with each other, and a point behind the bone; on the head, nothing forward of the bone.
 */
std::vector<UeVector> HammerBound(const std::string& bone)
{
    if (bone == "wp_bn")
        return {{0, 0, -6},    {1, 0.5, 10},  {-1, 0.5, 20}, {0.5, -1, 30},  {1.5, 0.5, 40}, {-12, -6, 44},
                {12, -6, 44},  {12, 6, 44},   {-12, 6, 44},  {-12, -6, 60},  {12, -6, 60},  {12, 6, 60},
                {-12, 6, 60},  {0, 0, 52.5},  {-2, 1.5, 15}, {2.5, -0.5, 35}};
    if (bone == "Bip001 Head") return {{0, 0, -4}, {3, -2, -1}, {-3, -0.5, 2}};
    return {};
}

/** The project's baked files, as a plugin would find them by their path below `public`. */
class FakeModels final : public IModelSource
{
public:
    bool BoundVertices(const std::string& asset, const std::string& bone, std::vector<UeVector>& out) const override
    {
        out = asset == "assets/hammer.glb" ? HammerBound(bone) : std::vector<UeVector>();
        return !out.empty();
    }
    std::vector<std::string> Assets() const override { return {"assets/hammer.glb", "assets/slime.glb"}; }
    bool Describe(const std::string& asset, ModelAsset& out) const override
    {
        if (asset == "assets/hammer.glb")
        {
            out.Clips = {{"idle", 1.5f}, {"Animation", 0.8f}, {"fall", 1.2f}, {"basic", 0.6f}, {"extra", 2.0f}};
            out.Min = {-30, -40, -5};
            out.Max = {30, 40, 175};
            return true;
        }
        if (asset == "assets/slime.glb")
        {
            out.Clips = {{"idle", 1.0f}};
            out.Min = {-50, -50, 0};
            out.Max = {50, 50, 60};
            return true;
        }
        return false;
    }
};

/** Bones of node 0 stand one metre above it, unturned. */
class FakePose final : public IPoseSource
{
public:
    const Stage* Shown = nullptr;
    bool BonePoint(std::int32_t node, const std::string& bone, const UeVector& local, UeVector& out) const override
    {
        if (!Shown || node != 0 || (bone != "wp_bn" && bone != "Backbone")) return false;
        for (const NodeView& view : Shown->Current().Nodes)
            if (view.Id == node && view.Visible)
            {
                out = {view.Location.X + local.X, view.Location.Y + local.Y, view.Location.Z + 100 + local.Z};
                return true;
            }
        return false;
    }
};

void WriteVector(Json::Writer& writer, const char* key, const UeVector& v)
{
    writer.Key(key);
    writer.BeginArray();
    writer.Float(static_cast<float>(v.X));
    writer.Float(static_cast<float>(v.Y));
    writer.Float(static_cast<float>(v.Z));
    writer.EndArray();
}

void WriteRotator(Json::Writer& writer, const char* key, const UeRotator& r)
{
    writer.Key(key);
    writer.BeginArray();
    writer.Float(static_cast<float>(r.Pitch));
    writer.Float(static_cast<float>(r.Yaw));
    writer.Float(static_cast<float>(r.Roll));
    writer.EndArray();
}

void WriteColor(Json::Writer& writer, const char* key, const LinearColor& c)
{
    writer.Key(key);
    writer.BeginArray();
    for (const float channel : {c.R, c.G, c.B, c.A}) writer.Float(channel);
    writer.EndArray();
}

/** Bytes as two hex digits each, for the script to read back. */
std::string Hex(const std::vector<std::uint8_t>& bytes)
{
    static const char digits[] = "0123456789abcdef";
    std::string text;
    text.reserve(bytes.size() * 2);
    for (const std::uint8_t value : bytes)
    {
        text += digits[value >> 4];
        text += digits[value & 15];
    }
    return text;
}

const char* BlendName(BlendMode blend)
{
    return blend == BlendMode::Opaque ? "opaque" : blend == BlendMode::Additive ? "additive" : "translucent";
}

const char* SurfaceName(SurfaceKind surface)
{
    return surface == SurfaceKind::Lit ? "lit" : surface == SurfaceKind::Shell ? "shell" : "ink";
}

const char* MaskName(MaskKind kind)
{
    return kind == MaskKind::Brush ? "brush" : kind == MaskKind::Skin ? "skin" : "light";
}

/** A mask that repeats across U, as the script compares it with the shared pixels. */
void WriteWrapMask(Json::Writer& out, const WrapMask& mask)
{
    out.Key("width");
    out.Integer(mask.Width);
    out.Key("height");
    out.Integer(mask.Height);
    out.Key("alpha");
    out.String(Hex(mask.Alpha));
}

/** What the core made of the frame just drawn. */
void Snapshot(Json::Writer& writer, const Stage& stage)
{
    const Scene& scene = stage.Current();
    writer.BeginObject();
    writer.Key("frame");
    writer.Integer(scene.Frame);
    writer.Key("camera");
    writer.BeginObject();
    WriteVector(writer, "location", scene.Camera.Location);
    WriteRotator(writer, "rotation", scene.Camera.Rotation);
    writer.Key("near");
    writer.Float(static_cast<float>(scene.Camera.Near));
    writer.Key("far");
    writer.Float(static_cast<float>(scene.Camera.Far));
    writer.EndObject();
    writer.Key("fog");
    writer.BeginArray();
    writer.Float(static_cast<float>(scene.FogStart));
    writer.Float(static_cast<float>(scene.FogEnd));
    writer.EndArray();
    writer.Key("nodes");
    writer.BeginArray();
    for (const NodeView& node : scene.Nodes)
    {
        writer.BeginObject();
        writer.Key("id");
        writer.Integer(node.Id);
        writer.Key("model");
        writer.String(node.Model);
        writer.Key("asset");
        writer.String(node.Asset);
        writer.Key("visible");
        writer.Boolean(node.Visible);
        writer.Key("copy");
        writer.Integer(node.Copy);
        WriteVector(writer, "location", node.Location);
        WriteRotator(writer, "rotation", node.Rotation);
        writer.Key("lift");
        writer.Float(static_cast<float>(node.Lift));
        writer.Key("scale");
        writer.Float(static_cast<float>(node.Scale));
        writer.Key("hidden");
        writer.Boolean(node.Hidden);
        writer.Key("tinted");
        writer.Boolean(node.Tinted);
        WriteColor(writer, "tint", node.Tint);
        writer.Key("opacity");
        writer.Float(node.Opacity);
        WriteColor(writer, "flash", node.Flash);
        writer.Key("flashAmount");
        writer.Float(node.FlashAmount);
        writer.Key("textureOffset");
        writer.BeginArray();
        writer.Float(node.TextureOffset.U);
        writer.Float(node.TextureOffset.V);
        writer.EndArray();
        writer.Key("pose");
        writer.BeginArray();
        for (const PoseSample& sample : node.Pose)
        {
            writer.BeginObject();
            writer.Key("take");
            writer.String(sample.Take);
            writer.Key("region");
            writer.String(sample.Region);
            writer.Key("seconds");
            writer.Float(sample.Seconds);
            writer.Key("whole");
            writer.Boolean(sample.Whole);
            writer.Key("weight");
            writer.Float(sample.Weight);
            writer.Key("blend");
            writer.Float(sample.Blend);
            writer.EndObject();
        }
        writer.EndArray();
        writer.EndObject();
    }
    writer.EndArray();
    writer.Key("models");
    writer.BeginObject();
    for (const auto& entry : stage.Models())
    {
        writer.Key(entry.first.c_str());
        writer.BeginObject();
        writer.Key("parts");
        writer.BeginArray();
        for (const PartView& part : entry.second.Parts)
        {
            writer.BeginObject();
            writer.Key("bone");
            writer.String(part.Bone);
            writer.Key("mesh");
            writer.String(part.Mesh);
            WriteVector(writer, "location", part.Location);
            WriteRotator(writer, "rotation", part.Rotation);
            WriteVector(writer, "scale", part.Scale);
            WriteColor(writer, "color", part.Color);
            writer.Key("glow");
            writer.Float(part.Glow);
            WriteColor(writer, "shine", PartShine(part, stage.Options().metals));
            writer.Key("power");
            writer.Float(part.Power);
            writer.EndObject();
        }
        writer.EndArray();
        writer.Key("paints");
        writer.BeginArray();
        for (const PaintView& paint : entry.second.Paints)
        {
            writer.BeginObject();
            writer.Key("pattern");
            writer.String(paint.Pattern);
            WriteColor(writer, "color", paint.Color);
            writer.Key("glow");
            writer.Float(paint.Glow);
            writer.EndObject();
        }
        writer.EndArray();
        writer.EndObject();
    }
    writer.EndObject();
    writer.Key("counts");
    writer.BeginObject();
    for (const auto& count : scene.Counts)
    {
        writer.Key(count.first.c_str());
        writer.Integer(count.second);
    }
    writer.EndObject();
    writer.Key("draws");
    writer.BeginArray();
    for (const DrawItem& item : scene.Draws)
    {
        writer.BeginObject();
        writer.Key("kind");
        writer.String(item.Kind);
        writer.Key("mesh");
        writer.String(item.Mesh);
        writer.Key("vertices");
        writer.Integer(static_cast<std::int64_t>(item.Own.Positions.size()));
        writer.Key("triangles");
        writer.Integer(static_cast<std::int64_t>(item.Own.Triangles.size() / 3));
        WriteVector(writer, "location", item.Location);
        WriteRotator(writer, "rotation", item.Rotation);
        WriteVector(writer, "scale", item.Scale);
        WriteColor(writer, "color", item.Color);
        writer.Key("blend");
        writer.String(BlendName(item.Blend));
        writer.Key("surface");
        writer.String(SurfaceName(item.Surface));
        writer.Key("socketBone");
        writer.String(item.SocketBone);
        writer.Key("words");
        writer.BeginArray();
        for (const LabelWords& words : item.Words)
        {
            writer.BeginObject();
            writer.Key("text");
            writer.String(words.Text);
            WriteVector(writer, "location", words.Location);
            WriteColor(writer, "color", words.Color);
            writer.Key("height");
            writer.Float(static_cast<float>(words.Height));
            writer.EndObject();
        }
        writer.EndArray();
        writer.Key("outlined");
        writer.Boolean(item.Outlined);
        WriteColor(writer, "outline", item.Outline);
        writer.Key("outlineWidth");
        writer.Float(item.OutlineWidth);
        writer.Key("mask");
        writer.String(item.Mask);
        writer.Key("maskKind");
        writer.String(MaskName(item.MaskOf));
        writer.Key("maskRoughness");
        writer.Float(item.MaskRoughness);
        writer.Key("image");
        writer.String(item.Image);
        writer.Key("imageLuminance");
        writer.Boolean(item.ImageLuminance);
        writer.Key("painted");
        writer.String(Hex(item.Painted));
        writer.Key("paintedWidth");
        writer.Integer(item.PaintedWidth);
        writer.Key("paintedHeight");
        writer.Integer(item.PaintedHeight);
        writer.EndObject();
    }
    writer.EndArray();
    writer.Key("statics");
    writer.BeginArray();
    for (const StaticView& view : stage.Statics())
    {
        writer.BeginObject();
        writer.Key("id");
        writer.String(view.Id);
        writer.Key("parts");
        writer.Integer(static_cast<std::int64_t>(view.Parts.size()));
        WriteVector(writer, "offset", view.Offset);
        writer.EndObject();
    }
    writer.EndArray();
    const EnvironmentView& environment = stage.Environment();
    writer.Key("environment");
    writer.BeginObject();
    WriteColor(writer, "background", environment.Background);
    WriteVector(writer, "sun", environment.Sun.Direction);
    writer.Key("shadows");
    writer.Boolean(environment.Shadows);
    writer.EndObject();
    writer.EndObject();
}

// Checks C++ can make alone.

void CheckSpace()
{
    Random random;
    for (int i = 0; i < 500; ++i)
    {
        const double yaw = random.Next(-7, 7), pitch = random.Next(-3.2, 3.2), roll = random.Next(-3.2, 3.2);
        const Contract::Vec3 v{static_cast<float>(random.Next(-2, 2)), static_cast<float>(random.Next(-2, 2)),
                               static_cast<float>(random.Next(-2, 2))};
        const Contract::Vec3 turned = RotateGame(yaw, pitch, roll, v);
        const UeVector expected = ToUeAxes(turned.x, turned.y, turned.z);
        const UeVector actual = RotateUe(ToUeRotator(yaw, pitch, roll), ToUeAxes(v.x, v.y, v.z));
        Record("a game turn and its Unreal rotator turn a vector alike", Distance(expected, actual) < 1e-4,
               Show(expected) + " vs " + Show(actual));
    }
    const double quarter = std::acos(0.0);
    const Contract::Vec3 right = RotateGame(quarter, 0, 0, {0, 0, 1});
    Record("game yaw turns forward toward right", std::fabs(right.x - 1) < 1e-6 && std::fabs(right.z) < 1e-6);
    Record("Unreal yaw turns forward toward right",
           Distance(RotateUe(ToUeRotator(quarter), {1, 0, 0}), {0, 1, 0}) < 1e-9);
    const Contract::Vec3 tipped = RotateGame(0, quarter, 0, {0, 1, 0});
    Record("game pitch tips the top forward", std::fabs(tipped.z - 1) < 1e-6);
    const Contract::Vec3 lifted = RotateGame(0, 0, quarter, {1, 0, 0});
    Record("game roll lifts the right side", std::fabs(lifted.y - 1) < 1e-6);
    const UeVector point = ToUePoint({1, 2, 3});
    Record("a game point is Unreal's (100 z, 100 x, 100 y)", Distance(point, {300, 100, 200}) < 1e-9, Show(point));
    const Contract::Vec3 back = FromUePoint(point);
    Record("an Unreal point reads back as the game point", std::fabs(back.x - 1) + std::fabs(back.y - 2) + std::fabs(back.z - 3) < 1e-6);
    // The swap of axes is a turn, not a mirror: the frame of the game's axes keeps its handedness.
    const UeVector x = ToUeAxes(1, 0, 0), y = ToUeAxes(0, 1, 0), z = ToUeAxes(0, 0, 1);
    Record("the axis swap keeps handedness", DotUe(CrossUe(x, y), z) > 0.999);
    for (const UeVector& direction : std::vector<UeVector>{{1, 0, 0}, {0, 1, 0}, {-3, 2, 1}, {0.2, -0.1, -5}, {0, 0, 1}, {0, 0, -1}})
    {
        const UeVector forward = RotateUe(LookRotator(direction), {1, 0, 0});
        if (direction.X != 0 || direction.Y != 0)
            Record("a look rotator turns +X to its direction", Distance(forward, Normal(direction)) < 1e-9, Show(forward));
        const UeVector up = RotateUe(UpRotator(direction), {0, 0, 1});
        Record("an up rotator turns +Z to its direction", Distance(up, Normal(direction)) < 1e-9, Show(up));
    }
    Record("Unreal's horizontal field of view widens the vertical one by the aspect",
           std::fabs(HorizontalFov(2 * std::atan(0.5), 2) - 90) < 1e-9);
}

void CheckColours()
{
    const LinearColor red = HexColor("#ff0000");
    Record("#ff0000 is linear red", red.R == 1 && red.G == 0 && red.B == 0 && red.A == 1);
    const LinearColor grey = HexColor("#808080", 0.5f);
    Record("sRGB grey is darker in linear space", std::fabs(grey.R - 0.2158605f) < 1e-5 && grey.A == 0.5f);
    const LinearColor short_ = HexColor("#0f08");
    Record("short hex colours read each digit twice", short_.R == 0 && short_.G == 1 && std::fabs(short_.A - 0x88 / 255.0f) < 1e-6);
    const LinearColor unknown = HexColor("tomato");
    Record("an unreadable colour is white", unknown.R == 1 && unknown.G == 1 && unknown.B == 1);
}

void CheckMeshes()
{
    for (const std::string& key : UnitMeshKeys())
    {
        const MeshData& mesh = UnitMesh(key);
        Record("every unit mesh has triangles", !mesh.Triangles.empty() && mesh.Triangles.size() % 3 == 0, key);
        const bool closed = key.rfind("shape ", 0) == 0 || key == "rock" || key == "block";
        for (std::size_t at = 0; at + 2 < mesh.Triangles.size(); at += 3)
        {
            const auto ia = static_cast<std::size_t>(mesh.Triangles[at]);
            const auto ib = static_cast<std::size_t>(mesh.Triangles[at + 1]);
            const auto ic = static_cast<std::size_t>(mesh.Triangles[at + 2]);
            const UeVector &a = mesh.Positions[ia], &b = mesh.Positions[ib], &c = mesh.Positions[ic];
            // Counter-clockwise as seen from the front: cross(c - a, b - a) leaves the front.
            const UeVector front = CrossUe(Sub(c, a), Sub(b, a));
            // A lathe's pole has triangles of no area, which face nowhere.
            if (closed && DotUe(front, front) > 1e-12)
            {
                const UeVector middle{(a.X + b.X + c.X) / 3, (a.Y + b.Y + c.Y) / 3, (a.Z + b.Z + c.Z) / 3};
                Record("closed unit meshes face out in Unreal's winding", DotUe(front, middle) > 0, key);
            }
            if (!mesh.Normals.empty() && DotUe(front, front) > 1e-12)
                for (const std::size_t corner : {ia, ib, ic})
                    Record("normals leave the front of their faces", DotUe(front, mesh.Normals[corner]) > 0, key);
        }
    }
    const auto Extent = [](const std::string& key) {
        double most = 0;
        for (const UeVector& p : UnitMesh(key).Positions) most = std::max(most, std::max(std::fabs(p.X), std::max(std::fabs(p.Y), std::fabs(p.Z))));
        return most;
    };
    Record("a unit box is a metre across", std::fabs(Extent("shape box") - 50) < 1e-9);
    bool round = true;
    for (const UeVector& p : UnitMesh("rock").Positions) round = round && std::fabs(std::sqrt(DotUe(p, p)) - 100) < 1e-6;
    Record("a block reaches a metre from its middle and a rock's corners are a metre from it", std::fabs(Extent("block") - 100) < 1e-9 && round);
    Record("a disc has a radius of a metre", std::fabs(Extent("disc") - 100) < 1e-9);
    const std::string discKey = "disc";
    const MeshData& disc = UnitMesh(discKey);
    Record("ground marks face up", !disc.Normals.empty() && disc.Normals[0].Z == 1);
    const std::string squareKey = "screen square";
    const MeshData& square = UnitMesh(squareKey);
    Record("camera quads face back toward the camera", !square.Normals.empty() && square.Normals[0].X == -1);
    Record("an unknown unit mesh is empty", UnitMesh("teapot").Triangles.empty());
    for (const char* shape : {"box", "sphere", "cylinder", "cone", "dome", "octahedron"})
    {
        // A skin is its shape, with U once around the upright axis and V from the foot to the crown.
        const std::string key = std::string("shape ") + shape + " skin";
        const MeshData& skin = UnitMesh(key);
        bool wrapped = skin.Coords.size() == skin.Positions.size() && skin.Positions.size() == UnitMesh(std::string("shape ") + shape).Positions.size();
        double least = 2, most = -1;
        for (std::size_t at = 0; wrapped && at < skin.Positions.size(); ++at)
        {
            wrapped = std::fabs(skin.Coords[at].V - (skin.Positions[at].Z / 100 + 0.5)) < 1e-5;
            least = std::min(least, static_cast<double>(skin.Coords[at].U));
            most = std::max(most, static_cast<double>(skin.Coords[at].U));
        }
        for (std::size_t at = 0; wrapped && at + 2 < skin.Triangles.size(); at += 3)
        {
            float low = 2, high = -1;
            for (std::size_t corner = 0; corner < 3; ++corner)
            {
                const float u = skin.Coords[static_cast<std::size_t>(skin.Triangles[at + corner])].U;
                low = std::min(low, u);
                high = std::max(high, u);
            }
            // No triangle runs back across the whole wrap.
            wrapped = high - low <= 0.5f + 1e-5f;
        }
        Record("a skin wraps its shape once around the upright axis, from its foot to its crown", wrapped && most - least >= 0.75, key);
    }
}

void CheckJson()
{
    Json::Value value;
    std::string error;
    const bool read = Json::Parse(R"({"a":"é😀\n\"/","b":[1e-7,-0.5,1234567890123456789012,0.30000000000000004],"c":true,"d":null})", value, error);
    Record("JSON with escapes and numbers reads", read, error);
    const Json::Value* text = value.Find("a");
    Record("\\u escapes and surrogate pairs become UTF-8", text && text->Text == "\xC3\xA9\xF0\x9F\x98\x80\n\"/");
    const Json::Value* numbers = value.Find("b");
    Record("numbers read without the C library",
           numbers && numbers->Items.size() == 4 && std::fabs(numbers->Items[0].Amount - 1e-7) < 1e-20 &&
               numbers->Items[1].Amount == -0.5 && std::fabs(numbers->Items[2].Amount / 1.234567890123456789012e21 - 1) < 1e-12 &&
               std::fabs(numbers->Items[3].Amount - 0.3) < 1e-15);
    for (const char* broken : {"{", "[1,]", "{\"a\" 1}", "\"open", "01x", "{} x", "nul"})
    {
        Json::Value ignored;
        std::string reason;
        Record("broken JSON is refused with a reason", !Json::Parse(broken, ignored, reason) && !reason.empty(), broken);
    }
    Json::Writer writer;
    writer.BeginObject();
    writer.Key("t");
    writer.String("q\"\\\x01\xED\x95\x9C");
    writer.Key("f");
    writer.Float(0.1f);
    writer.Key("i");
    writer.Integer(-7);
    writer.EndObject();
    const std::string written = writer.Take();
    Record("the writer escapes what JSON needs and keeps UTF-8", written == "{\"t\":\"q\\\"\\\\\\u0001\xED\x95\x9C\",\"f\":0.1,\"i\":-7}", written);
    Contract::Hello hello;
    Record("a message that is not an object is refused", !Contract::Decode("[]", hello, error) && !error.empty());
}

void CheckLines(const std::string& text)
{
    std::vector<std::string> whole;
    std::size_t from = 0;
    for (std::size_t end; (end = text.find('\n', from)) != std::string::npos; from = end + 1)
        if (end > from) whole.push_back(text.substr(from, end - from));
    LineReader reader;
    std::vector<std::string> pieces;
    std::size_t at = 0;
    for (std::size_t step = 1; at < text.size(); step = step % 97 + 1)
    {
        const std::size_t count = std::min(step * 13, text.size() - at);
        reader.Append(text.data() + at, count);
        at += count;
        for (std::string line; reader.Next(line);) pieces.push_back(line);
    }
    Record("a stream split anywhere reads as the same lines", pieces == whole);
}

void CheckKeys()
{
    Record("a baked file is kept under its path below public",
           BakedKey("./assets/raid/arena/raid-banks.glb?v=0123456789ab") == "assets/raid/arena/raid-banks.glb" &&
               BakedKey("https://example.invalid/game/assets/monsters/green%20blob.glb#x") == "assets/monsters/green blob.glb");
    Record("a file from elsewhere has no baked name",
           BakedKey("./player-assets/playable/hammer.glb").empty() && BakedKey("blob:https://example.invalid/0f1e").empty() &&
               BakedKey("./myassets/x.glb").empty() && BakedKey("./assets/%zz.glb").empty());
}

void CheckGreeting()
{
    FakeModels models;
    Session session(models);
    session.Announce({"shadows", "grading"});
    Json::Value envelope;
    std::string error;
    Contract::Hello hello;
    std::string data;
    bool read = Json::Parse(session.Greeting(), envelope, error);
    if (read) Json::ReadField(envelope, "data", data);
    read = read && Contract::Decode(data, hello, error);
    Record("the greeting outside a session lists the files and the features", read && hello.assets.size() == 2 &&
                                                                                    hello.features.size() == 2 && hello.poseLayers,
           error);
    session.Receive(R"({"session":3,"kind":"open"})");
    session.Receive(R"({"session":3,"kind":"warm","data":"{\"lights\":[],\"textures\":[]}"})");
    session.Pump();
    const std::vector<std::string> replies = session.TakeReplies();
    Record("a warm message is answered with a report of no models",
           replies.size() == 2 && replies[1].find("\"kind\":\"report\"") != std::string::npos &&
               replies[1].find("models\\\":[]") != std::string::npos,
           replies.empty() ? "" : replies.back());
}
} // namespace

int main(int argc, char** argv)
{
    if (argc < 3)
    {
        std::fprintf(stderr, "usage: StageCoreTest <session.jsonl> <result.json>\n");
        return 2;
    }
    std::string text;
    if (FILE* input = std::fopen(argv[1], "rb"))
    {
        char buffer[65536];
        for (std::size_t count; (count = std::fread(buffer, 1, sizeof buffer, input)) > 0;) text.append(buffer, count);
        std::fclose(input);
    }
    else
    {
        std::fprintf(stderr, "cannot read %s\n", argv[1]);
        return 2;
    }

    CheckSpace();
    CheckColours();
    CheckMeshes();
    CheckJson();
    CheckLines(text);
    CheckKeys();
    CheckGreeting();

    FakeModels models;
    FakePose pose;
    Session session(models);
    Json::Writer out;
    out.BeginObject();
    out.Key("snapshots");
    out.BeginArray();
    std::vector<std::string> replies;
    std::vector<std::pair<std::string, std::string>> crossed;
    LineReader lines;
    lines.Append(text.data(), text.size());
    for (std::string line; lines.Next(line);)
    {
        Json::Value envelope;
        std::string error;
        if (!Json::Parse(line, envelope, error)) continue;
        std::string kind, data;
        Json::ReadField(envelope, "kind", kind);
        Json::ReadField(envelope, "data", data);
        if (kind == "pump")
        {
            if (session.Pump() && session.Current())
            {
                pose.Shown = session.Current();
                session.Draw(pose);
                Snapshot(out, *session.Current());
            }
            for (std::string& reply : session.TakeReplies()) replies.push_back(std::move(reply));
            continue;
        }
        session.Receive(line);
        // Each message read and written again, for the script to compare with what was sent.
        bool decoded = false;
        std::string again;
        if (kind == "stage")
        {
            Contract::Stage message;
            decoded = Contract::Decode(data, message, error);
            again = Contract::Encode(message);
        }
        else if (kind == "models")
        {
            Contract::Models message;
            decoded = Contract::Decode(data, message, error);
            again = Contract::Encode(message);
        }
        else if (kind == "frame")
        {
            Contract::Frame message;
            decoded = Contract::Decode(data, message, error);
            again = Contract::Encode(message);
        }
        else if (kind == "options")
        {
            Contract::Options message;
            decoded = Contract::Decode(data, message, error);
            again = Contract::Encode(message);
        }
        else continue;
        if (decoded) crossed.push_back({kind, again});
        else Record("every message the script sent decodes", false, kind + ": " + error);
    }
    out.EndArray();
    out.Key("replies");
    out.BeginArray();
    for (const std::string& reply : replies) out.Raw(reply);
    out.EndArray();
    out.Key("crossed");
    out.BeginArray();
    for (const auto& message : crossed)
    {
        out.BeginObject();
        out.Key("kind");
        out.String(message.first);
        out.Key("json");
        out.Raw(message.second);
        out.EndObject();
    }
    out.EndArray();
    // Every light mask at three roughnesses, for the script to compare with the shared pixels.
    out.Key("lightMasks");
    out.BeginArray();
    for (const char* pattern : {"halo", "glint", "haze", "mist", "status-spread", "fire-rim", "frost", "burst", "void", "gloom",
                                "flame", "no such pattern"})
        for (const float roughness : {0.0f, 0.5f, 0.9f})
        {
            const LightMask mask = MakeLightMask(pattern, roughness);
            const std::string alpha = Hex(mask.Alpha);
            out.BeginObject();
            out.Key("pattern");
            out.String(pattern);
            out.Key("roughness");
            out.Float(roughness);
            out.Key("size");
            out.Integer(mask.Size);
            out.Key("alpha");
            out.String(alpha);
            out.EndObject();
        }
    out.EndArray();
    // The dry brush at every roughness level and every barrier skin, for the same comparison.
    out.Key("brushMasks");
    out.BeginArray();
    for (const float roughness : {0.0f, 0.25f, 0.5f, 0.75f, 1.0f})
    {
        out.BeginObject();
        out.Key("roughness");
        out.Float(roughness);
        WriteWrapMask(out, MakeBrushMask(roughness));
        out.EndObject();
    }
    out.EndArray();
    out.Key("barrierMasks");
    out.BeginArray();
    for (const char* surface : {"facets", "ripple", "crackle", "no such surface"})
    {
        out.BeginObject();
        out.Key("surface");
        out.String(surface);
        WriteWrapMask(out, MakeBarrierMask(surface));
        out.EndObject();
    }
    out.EndArray();
    // The skin the hammer's edges were measured on, for the script to measure the same way.
    out.Key("boundVertices");
    out.BeginObject();
    for (const char* bone : {"wp_bn", "Bip001 Head"})
    {
        out.Key(bone);
        out.BeginArray();
        for (const UeVector& point : HammerBound(bone))
        {
            out.BeginArray();
            out.Float(static_cast<float>(point.X));
            out.Float(static_cast<float>(point.Y));
            out.Float(static_cast<float>(point.Z));
            out.EndArray();
        }
        out.EndArray();
    }
    out.EndObject();
    out.Key("checks");
    out.BeginArray();
    int failed = 0;
    for (const Check& check : checks)
    {
        failed += check.Ok ? 0 : 1;
        out.BeginObject();
        out.Key("name");
        out.String(check.Name);
        out.Key("ok");
        out.Boolean(check.Ok);
        out.Key("detail");
        out.String(check.Detail);
        out.EndObject();
    }
    out.EndArray();
    out.EndObject();
    const std::string result = out.Take();
    FILE* output = std::fopen(argv[2], "wb");
    if (!output)
    {
        std::fprintf(stderr, "cannot write %s\n", argv[2]);
        return 2;
    }
    std::fwrite(result.data(), 1, result.size(), output);
    std::fclose(output);
    std::printf("%d of %d core checks passed\n", static_cast<int>(checks.size()) - failed, static_cast<int>(checks.size()));
    return failed ? 1 : 0;
}
