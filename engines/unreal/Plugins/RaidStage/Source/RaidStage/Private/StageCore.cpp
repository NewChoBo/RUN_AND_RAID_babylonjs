#include "StageCore.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <limits>
#include <set>
#include <utility>

#include "StageContractJson.h"

namespace RaidStage
{
namespace
{
constexpr double HalfTurn = 3.14159265358979323846;
constexpr double DegreesPerRadian = 180.0 / HalfTurn;
/** The width of a line the contract asks to be as thin as the driver draws, in metres. */
constexpr double Hairline = 0.035;

/** A point or direction in the game's space, in metres. */
struct GameVector
{
    double x = 0, y = 0, z = 0;
};

GameVector operator+(const GameVector& a, const GameVector& b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
GameVector operator-(const GameVector& a, const GameVector& b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
GameVector operator*(const GameVector& a, double s) { return {a.x * s, a.y * s, a.z * s}; }
double Dot(const GameVector& a, const GameVector& b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
GameVector Cross(const GameVector& a, const GameVector& b)
{
    return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x};
}
double Length(const GameVector& a) { return std::sqrt(Dot(a, a)); }
GameVector Normalized(const GameVector& a)
{
    const double length = Length(a);
    return length > 1e-12 ? a * (1 / length) : GameVector{};
}
GameVector Game(const Contract::Vec3& v) { return {v.x, v.y, v.z}; }
UeVector Ue(const GameVector& v) { return {v.z * UnitsPerMetre, v.x * UnitsPerMetre, v.y * UnitsPerMetre}; }
UeVector UeAxes(const GameVector& v) { return {v.z, v.x, v.y}; }

UeVector Plus(const UeVector& a, const UeVector& b) { return {a.X + b.X, a.Y + b.Y, a.Z + b.Z}; }
UeVector Times(const UeVector& a, double s) { return {a.X * s, a.Y * s, a.Z * s}; }

float Clamp01(double value) { return static_cast<float>(std::min(1.0, std::max(0.0, value))); }

/**
 * A mesh in the game's space, wound as Unity winds it: the corners of a front face run clockwise
 * as seen, so cross(b - a, c - a) points out of it. ToUe turns it into Unreal's.
 */
struct GameMesh
{
    std::vector<GameVector> Positions;
    std::vector<GameVector> Normals;
    std::vector<TexCoord> Coords;
    std::vector<LinearColor> Colors;
    std::vector<std::int32_t> Triangles;
};

MeshData ToUe(const GameMesh& mesh)
{
    MeshData out;
    out.Positions.reserve(mesh.Positions.size());
    for (const GameVector& position : mesh.Positions) out.Positions.push_back(Ue(position));
    out.Normals.reserve(mesh.Normals.size());
    for (const GameVector& normal : mesh.Normals) out.Normals.push_back(UeAxes(normal));
    out.Coords = mesh.Coords;
    out.Colors = mesh.Colors;
    out.Triangles.reserve(mesh.Triangles.size());
    // The axes turn without a mirror, so a face keeps its side; Unreal reads the other order.
    for (std::size_t at = 0; at + 2 < mesh.Triangles.size(); at += 3)
    {
        out.Triangles.push_back(mesh.Triangles[at]);
        out.Triangles.push_back(mesh.Triangles[at + 2]);
        out.Triangles.push_back(mesh.Triangles[at + 1]);
    }
    return out;
}

std::int32_t Index(std::size_t value) { return static_cast<std::int32_t>(value); }

/** Triangles with one normal per face. A triangle that faces the origin turns around. */
GameMesh Flat(const std::vector<GameVector>& corners, const std::vector<int>& triangles)
{
    GameMesh mesh;
    for (std::size_t at = 0; at + 2 < triangles.size(); at += 3)
    {
        GameVector a = corners[static_cast<std::size_t>(triangles[at])];
        GameVector b = corners[static_cast<std::size_t>(triangles[at + 1])];
        GameVector c = corners[static_cast<std::size_t>(triangles[at + 2])];
        GameVector normal = Cross(b - a, c - a);
        if (Dot(normal, a + b + c) < 0)
        {
            std::swap(b, c);
            normal = normal * -1;
        }
        normal = Normalized(normal);
        for (const GameVector& corner : {a, b, c})
        {
            mesh.Triangles.push_back(Index(mesh.Positions.size()));
            mesh.Positions.push_back(corner);
            mesh.Normals.push_back(normal);
        }
    }
    return mesh;
}

/** Average the face normals of corners that share a place, so curved bodies shade smoothly. */
GameMesh Smooth(GameMesh mesh)
{
    std::map<std::array<double, 3>, GameVector> sums;
    for (std::size_t i = 0; i < mesh.Positions.size(); ++i)
    {
        const GameVector& p = mesh.Positions[i];
        GameVector& sum = sums[{p.x, p.y, p.z}];
        sum = sum + mesh.Normals[i];
    }
    for (std::size_t i = 0; i < mesh.Positions.size(); ++i)
    {
        const GameVector& p = mesh.Positions[i];
        mesh.Normals[i] = Normalized(sums[{p.x, p.y, p.z}]);
    }
    return mesh;
}

/** A body of revolution about +Y through rings of (radius, height). */
GameMesh Lathe(const std::vector<std::pair<double, double>>& profile, int sides, bool smooth)
{
    std::vector<GameVector> corners;
    std::vector<int> triangles;
    for (const auto& ring : profile)
        for (int side = 0; side < sides; ++side)
        {
            const double angle = side * 2 * HalfTurn / sides;
            corners.push_back({ring.first * std::sin(angle), ring.second, ring.first * std::cos(angle)});
        }
    for (int ring = 0; ring + 1 < static_cast<int>(profile.size()); ++ring)
        for (int side = 0; side < sides; ++side)
        {
            const int a = ring * sides + side;
            const int b = ring * sides + (side + 1) % sides;
            const int c = a + sides;
            const int d = b + sides;
            triangles.insert(triangles.end(), {a, c, b, b, c, d});
        }
    GameMesh mesh = Flat(corners, triangles);
    return smooth ? Smooth(std::move(mesh)) : mesh;
}

GameMesh ShapeMesh(const std::string& shape)
{
    if (shape == "box")
    {
        std::vector<GameVector> corners;
        for (int corner = 0; corner < 8; ++corner)
            corners.push_back({(corner & 1) ? 0.5 : -0.5, (corner & 2) ? 0.5 : -0.5, (corner & 4) ? 0.5 : -0.5});
        const int faces[6][4] = {{0, 2, 3, 1}, {4, 5, 7, 6}, {0, 1, 5, 4}, {2, 6, 7, 3}, {0, 4, 6, 2}, {1, 3, 7, 5}};
        std::vector<int> triangles;
        for (const auto& f : faces) triangles.insert(triangles.end(), {f[0], f[1], f[2], f[0], f[2], f[3]});
        return Flat(corners, triangles);
    }
    if (shape == "octahedron")
        return Flat({{0.5, 0, 0}, {-0.5, 0, 0}, {0, 0.5, 0}, {0, -0.5, 0}, {0, 0, 0.5}, {0, 0, -0.5}},
                    {2, 4, 0, 2, 1, 4, 2, 5, 1, 2, 0, 5, 3, 0, 4, 3, 4, 1, 3, 1, 5, 3, 5, 0});
    if (shape == "cylinder") return Lathe({{0, -0.5}, {0.5, -0.5}, {0.5, 0.5}, {0, 0.5}}, 24, false);
    if (shape == "cone") return Lathe({{0, -0.5}, {0.5, -0.5}, {0, 0.5}}, 24, false);
    if (shape == "dome")
    {
        // The upper half of a sphere, stretched to fill the box from its floor to its top.
        std::vector<std::pair<double, double>> profile;
        for (int ring = 0; ring <= 8; ++ring)
        {
            const double angle = HalfTurn / 2 * ring / 8;
            profile.push_back({0.5 * std::sin(angle), std::cos(angle) - 0.5});
        }
        return Lathe(profile, 24, true);
    }
    std::vector<std::pair<double, double>> profile(13);
    for (int ring = 0; ring <= 12; ++ring)
    {
        const double angle = HalfTurn * ring / 12;
        profile[static_cast<std::size_t>(12 - ring)] = {0.5 * std::sin(angle), 0.5 * std::cos(angle)};
    }
    return Lathe(profile, 24, true);
}

GameMesh RockMesh()
{
    const double t = (1 + std::sqrt(5.0)) / 2;
    std::vector<GameVector> corners = {
        {-1, t, 0}, {1, t, 0}, {-1, -t, 0}, {1, -t, 0}, {0, -1, t}, {0, 1, t},
        {0, -1, -t}, {0, 1, -t}, {t, 0, -1}, {t, 0, 1}, {-t, 0, -1}, {-t, 0, 1},
    };
    for (GameVector& corner : corners) corner = Normalized(corner);
    return Flat(corners, {0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
                          3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1});
}

/** Flat on the ground, facing up, with a white centre that fades to its rim when `soft`. */
GameMesh DiscMesh(bool soft)
{
    constexpr int segments = 48;
    GameMesh mesh;
    mesh.Positions.push_back({});
    for (int i = 0; i < segments; ++i)
    {
        const double angle = i * 2 * HalfTurn / segments;
        mesh.Positions.push_back({std::sin(angle), 0, std::cos(angle)});
        mesh.Triangles.insert(mesh.Triangles.end(), {0, i + 1, (i + 1) % segments + 1});
    }
    mesh.Normals.assign(mesh.Positions.size(), {0, 1, 0});
    if (soft)
    {
        mesh.Colors.assign(mesh.Positions.size(), LinearColor{1, 1, 1, 0});
        mesh.Colors[0].A = 1;
    }
    return mesh;
}

/** A square of side 1 facing -Z, as a quad turned with the camera faces it. */
GameMesh ScreenSquare(bool soft)
{
    GameMesh mesh;
    if (!soft)
    {
        mesh.Positions = {{-0.5, -0.5, 0}, {0.5, -0.5, 0}, {0.5, 0.5, 0}, {-0.5, 0.5, 0}};
        mesh.Coords = {{0, 0}, {1, 0}, {1, 1}, {0, 1}};
        mesh.Triangles = {0, 2, 1, 0, 3, 2};
    }
    else
    {
        // A fan round a bright middle, fading to the edges.
        mesh.Positions = {{0, 0, 0}, {-0.5, -0.5, 0}, {0, -0.5, 0}, {0.5, -0.5, 0}, {0.5, 0, 0},
                          {0.5, 0.5, 0}, {0, 0.5, 0}, {-0.5, 0.5, 0}, {-0.5, 0, 0}};
        for (const GameVector& p : mesh.Positions) mesh.Coords.push_back({static_cast<float>(p.x + 0.5), static_cast<float>(p.y + 0.5)});
        for (int i = 1; i <= 8; ++i) mesh.Triangles.insert(mesh.Triangles.end(), {0, i % 8 + 1, i});
        mesh.Colors.assign(mesh.Positions.size(), LinearColor{1, 1, 1, 0});
        mesh.Colors[0].A = 1;
    }
    mesh.Normals.assign(mesh.Positions.size(), {0, 0, -1});
    return mesh;
}

GameMesh GroundSquare()
{
    GameMesh mesh;
    mesh.Positions = {{-1, 0, -1}, {1, 0, -1}, {1, 0, 1}, {-1, 0, 1}};
    mesh.Normals.assign(4, {0, 1, 0});
    mesh.Coords = {{0, 0}, {1, 0}, {1, 1}, {0, 1}};
    mesh.Triangles = {0, 2, 1, 0, 3, 2};
    return mesh;
}

/** Normals of a mesh whose corners are shared, averaged from its faces. */
void SharedNormals(GameMesh& mesh)
{
    mesh.Normals.assign(mesh.Positions.size(), GameVector{});
    for (std::size_t at = 0; at + 2 < mesh.Triangles.size(); at += 3)
    {
        const auto a = static_cast<std::size_t>(mesh.Triangles[at]);
        const auto b = static_cast<std::size_t>(mesh.Triangles[at + 1]);
        const auto c = static_cast<std::size_t>(mesh.Triangles[at + 2]);
        const GameVector face = Cross(mesh.Positions[b] - mesh.Positions[a], mesh.Positions[c] - mesh.Positions[a]);
        for (const std::size_t corner : {a, b, c}) mesh.Normals[corner] = mesh.Normals[corner] + face;
    }
    for (GameVector& normal : mesh.Normals) normal = Normalized(normal);
}

/**
 * A shape wrapped for a barrier's skin: U once around its upright axis, V from its foot (0) to its
 * crown (1). Every triangle has its own corners, so one that crosses the back of the wrap takes U
 * past 1 instead of running back across it, and a corner on the axis takes its triangle's U.
 */
GameMesh SkinMesh(GameMesh mesh)
{
    mesh.Coords.resize(mesh.Positions.size());
    for (std::size_t at = 0; at + 2 < mesh.Triangles.size(); at += 3)
    {
        std::array<double, 3> u{};
        std::array<bool, 3> onAxis{};
        double sumX = 0, sumZ = 0;
        for (std::size_t corner = 0; corner < 3; ++corner)
        {
            const GameVector& p = mesh.Positions[static_cast<std::size_t>(mesh.Triangles[at + corner])];
            onAxis[corner] = std::hypot(p.x, p.z) < 1e-9;
            u[corner] = 0.5 + std::atan2(p.x, p.z) / (2 * HalfTurn);
            sumX += p.x;
            sumZ += p.z;
        }
        const double middle = 0.5 + std::atan2(sumX, sumZ) / (2 * HalfTurn);
        for (std::size_t corner = 0; corner < 3; ++corner)
        {
            if (onAxis[corner]) u[corner] = middle;
            // Keep the triangle on the side of the wrap its middle is on.
            if (u[corner] - middle > 0.5) u[corner] -= 1;
            if (middle - u[corner] > 0.5) u[corner] += 1;
        }
        for (std::size_t corner = 0; corner < 3; ++corner)
        {
            const auto index = static_cast<std::size_t>(mesh.Triangles[at + corner]);
            mesh.Coords[index] = {static_cast<float>(u[corner]), static_cast<float>(mesh.Positions[index].y + 0.5)};
        }
    }
    return mesh;
}

const std::map<std::string, MeshData>& UnitMeshes()
{
    static const std::map<std::string, MeshData> meshes = [] {
        std::map<std::string, MeshData> made;
        for (const char* shape : {"box", "sphere", "cylinder", "cone", "dome", "octahedron"})
        {
            made[std::string("shape ") + shape] = ToUe(ShapeMesh(shape));
            made[std::string("shape ") + shape + " skin"] = ToUe(SkinMesh(ShapeMesh(shape)));
        }
        made["disc"] = ToUe(DiscMesh(false));
        made["soft disc"] = ToUe(DiscMesh(true));
        made["ground square"] = ToUe(GroundSquare());
        made["screen square"] = ToUe(ScreenSquare(false));
        made["soft square"] = ToUe(ScreenSquare(true));
        made["rock"] = ToUe(RockMesh());
        GameMesh block = ShapeMesh("box");
        for (GameVector& position : block.Positions) position = position * 2;
        made["block"] = ToUe(block);
        return made;
    }();
    return meshes;
}

std::string Number(double value)
{
    Json::Writer writer;
    writer.Float(static_cast<float>(value));
    return writer.Take();
}

const Contract::LightLevels& Levels(const Contract::LightLevelSet& set, const std::string& grading)
{
    if (grading == "off") return set.off;
    if (grading == "weak") return set.weak;
    if (grading == "strong") return set.strong;
    return set.medium;
}

LinearColor Rgb(const std::vector<float>& value, double scale = 1)
{
    if (value.size() < 3) return {0, 0, 0, 1};
    return {static_cast<float>(SrgbToLinear(value[0]) * scale), static_cast<float>(SrgbToLinear(value[1]) * scale),
            static_cast<float>(SrgbToLinear(value[2]) * scale), 1};
}

UeVector Direction(const std::vector<float>& value, const GameVector& otherwise)
{
    const GameVector direction = value.size() < 3 ? otherwise : Normalized({value[0], value[1], value[2]});
    return UeAxes(direction);
}

/** Mathf.Repeat. */
double Repeat(double value, double length)
{
    return std::min(length, std::max(0.0, value - std::floor(value / length) * length));
}

bool Close(float a, float b)
{
    return std::fabs(a - b) <= std::max(1e-6f * std::max(std::fabs(a), std::fabs(b)), 1e-6f);
}

/** About how wide a run of text is, in lines: a CJK character is a square, others are narrower. */
double TextWidth(const std::string& text)
{
    double width = 0;
    for (std::size_t at = 0; at < text.size(); ++at)
    {
        const auto byte = static_cast<unsigned char>(text[at]);
        if ((byte & 0xC0) == 0x80) continue;
        width += byte < 0x80 ? 0.55 : 1.0;
    }
    return width;
}
} // namespace

// Space and colour.

UeVector ToUePoint(const Contract::Vec3& point) { return Ue(Game(point)); }
UeVector ToUeAxes(double x, double y, double z) { return {z, x, y}; }
UeVector ToUeScale(const Contract::Vec3& size) { return {size.z, size.x, size.y}; }

Contract::Vec3 FromUePoint(const UeVector& point)
{
    return {static_cast<float>(point.Y / UnitsPerMetre), static_cast<float>(point.Z / UnitsPerMetre),
            static_cast<float>(point.X / UnitsPerMetre)};
}

UeRotator ToUeRotator(double yaw, double pitch, double roll)
{
    return {-pitch * DegreesPerRadian, yaw * DegreesPerRadian, -roll * DegreesPerRadian};
}

UeRotator LookRotator(const UeVector& d)
{
    return {std::atan2(d.Z, std::hypot(d.X, d.Y)) * DegreesPerRadian, std::atan2(d.Y, d.X) * DegreesPerRadian, 0};
}

UeRotator UpRotator(const UeVector& direction)
{
    const double length = std::sqrt(direction.X * direction.X + direction.Y * direction.Y + direction.Z * direction.Z);
    if (length < 1e-12) return {};
    const double z = std::min(1.0, std::max(-1.0, direction.Z / length));
    const double flat = std::hypot(direction.X, direction.Y);
    return {-std::acos(z) * DegreesPerRadian, flat < 1e-12 ? 0 : std::atan2(direction.Y, direction.X) * DegreesPerRadian, 0};
}

UeVector RotateUe(const UeRotator& rotator, const UeVector& v)
{
    const double p = rotator.Pitch / DegreesPerRadian, y = rotator.Yaw / DegreesPerRadian, r = rotator.Roll / DegreesPerRadian;
    const double sp = std::sin(p), cp = std::cos(p), sy = std::sin(y), cy = std::cos(y), sr = std::sin(r), cr = std::cos(r);
    // The rows of FRotationMatrix: where +X, +Y and +Z go.
    const UeVector x{cp * cy, cp * sy, sp};
    const UeVector yAxis{sr * sp * cy - cr * sy, sr * sp * sy + cr * cy, -sr * cp};
    const UeVector z{-(cr * sp * cy + sr * sy), cy * sr - cr * sp * sy, cr * cp};
    return Plus(Plus(Times(x, v.X), Times(yAxis, v.Y)), Times(z, v.Z));
}

Contract::Vec3 RotateGame(double yaw, double pitch, double roll, const Contract::Vec3& vector)
{
    double x = vector.x, y = vector.y, z = vector.z;
    // Roll about +Z takes +X toward +Y, pitch about +X takes +Y toward +Z, yaw about +Y takes +Z toward +X.
    double c = std::cos(roll), s = std::sin(roll);
    double nx = x * c - y * s, ny = x * s + y * c;
    x = nx;
    y = ny;
    c = std::cos(pitch);
    s = std::sin(pitch);
    ny = y * c - z * s;
    double nz = y * s + z * c;
    y = ny;
    z = nz;
    c = std::cos(yaw);
    s = std::sin(yaw);
    nx = x * c + z * s;
    nz = -x * s + z * c;
    return {static_cast<float>(nx), static_cast<float>(y), static_cast<float>(nz)};
}

double HorizontalFov(double verticalRadians, double aspect)
{
    return 2 * std::atan(std::tan(verticalRadians / 2) * aspect) * DegreesPerRadian;
}

UeVector ToUeBonePoint(const Contract::Vec3& point)
{
    return {point.x * UnitsPerMetre, point.z * UnitsPerMetre, point.y * UnitsPerMetre};
}

UeRotator ToUeBoneRotator(double yaw, double pitch, double roll)
{
    // Where each Unreal axis of a unit shape goes: back to the game axis it was made from (Unreal +Y
    // is game +X, taken the other way to undo the mirror), turned in glTF space, then swapped.
    const auto axis = [&](const Contract::Vec3& game) {
        const Contract::Vec3 turned = RotateGame(yaw, pitch, roll, game);
        return UeVector{turned.x, turned.z, turned.y};
    };
    const UeVector x = axis({0, 0, 1}), y = axis({-1, 0, 0}), z = axis({0, 1, 0});
    // FMatrix::Rotator: yaw and pitch from where +X goes, roll from where +Y and +Z go.
    const UeRotator flat{std::atan2(x.Z, std::hypot(x.X, x.Y)) * DegreesPerRadian, std::atan2(x.Y, x.X) * DegreesPerRadian, 0};
    const UeVector side = RotateUe(flat, {0, 1, 0});
    const auto dot = [](const UeVector& a, const UeVector& b) { return a.X * b.X + a.Y * b.Y + a.Z * b.Z; };
    return {flat.Pitch, flat.Yaw, std::atan2(dot(z, side), dot(y, side)) * DegreesPerRadian};
}

float SrgbToLinear(float value)
{
    return value <= 0.04045f ? value / 12.92f : static_cast<float>(std::pow((value + 0.055) / 1.055, 2.4));
}

std::string BakedKey(const std::string& url)
{
    const std::string path = url.substr(0, url.find_first_of("?#"));
    // The first `assets/` that starts a path segment and is followed by a name.
    std::size_t start = std::string::npos;
    for (std::size_t at = path.find("assets/"); at != std::string::npos; at = path.find("assets/", at + 1))
        if ((at == 0 || path[at - 1] == '/') && at + 7 < path.size() && path[at + 7] != '/')
        {
            start = at;
            break;
        }
    if (start == std::string::npos) return "";
    std::string key;
    for (std::size_t at = start; at < path.size(); ++at)
    {
        if (path[at] != '%')
        {
            key += path[at];
            continue;
        }
        const auto Digit = [](char c) {
            if (c >= '0' && c <= '9') return c - '0';
            if (c >= 'a' && c <= 'f') return c - 'a' + 10;
            if (c >= 'A' && c <= 'F') return c - 'A' + 10;
            return -1;
        };
        const int high = at + 2 < path.size() ? Digit(path[at + 1]) : -1;
        const int low = at + 2 < path.size() ? Digit(path[at + 2]) : -1;
        // An address that cannot be decoded names no baked file.
        if (high < 0 || low < 0) return "";
        key += static_cast<char>(high * 16 + low);
        at += 2;
    }
    return key;
}

namespace
{
/** The bytes of an sRGB hex colour (#rgb, #rgba, #rrggbb, #rrggbbaa); false when it cannot be read. */
bool HexBytes(const std::string& hex, int (&channels)[4])
{
    const auto Digit = [](char c) {
        if (c >= '0' && c <= '9') return c - '0';
        if (c >= 'a' && c <= 'f') return c - 'a' + 10;
        if (c >= 'A' && c <= 'F') return c - 'A' + 10;
        return -1;
    };
    const std::size_t count = hex.size() > 0 ? hex.size() - 1 : 0;
    if (hex.empty() || hex[0] != '#' || (count != 3 && count != 4 && count != 6 && count != 8)) return false;
    for (int& channel : channels) channel = 255;
    const bool shortForm = count <= 4;
    for (std::size_t channel = 0; channel < (shortForm ? count : count / 2); ++channel)
    {
        int value = 0;
        if (shortForm)
        {
            const int digit = Digit(hex[1 + channel]);
            if (digit < 0) return false;
            value = digit * 17;
        }
        else
        {
            const int high = Digit(hex[1 + 2 * channel]), low = Digit(hex[2 + 2 * channel]);
            if (high < 0 || low < 0) return false;
            value = high * 16 + low;
        }
        channels[channel] = value;
    }
    return true;
}
} // namespace

LinearColor HexColor(const std::string& hex, float alpha)
{
    int channels[4];
    if (!HexBytes(hex, channels)) return {1, 1, 1, alpha};
    return {SrgbToLinear(channels[0] / 255.0f), SrgbToLinear(channels[1] / 255.0f), SrgbToLinear(channels[2] / 255.0f),
            alpha * channels[3] / 255.0f};
}

// Light masks: packages/engine-core/src/runtime/light-mask.ts, line for line.

namespace
{
const std::set<std::string>& LightPatterns()
{
    static const std::set<std::string> patterns = {"halo",     "glint", "haze", "mist", "status-spread", "fire-rim",
                                                   "frost",    "burst", "void", "gloom", "flame"};
    return patterns;
}

double LightAlpha(const std::string& shape, double pointU, double pointV, double roughness)
{
    double u = pointU, v = pointV;
    const double radiusSquared = u * u + v * v;
    if (radiusSquared >= 1 && shape != "flame") return 0;
    double texture = 1;
    if (roughness > 0 && radiusSquared > 0)
    {
        const double radius = std::sqrt(radiusSquared);
        const double angle = std::atan2(v, u);
        const double fringe = 0.2 * std::sin(17 * angle) + 0.12 * std::cos(29 * angle + radius * 36);
        const double warp = 1 + roughness * radius * fringe;
        u *= warp;
        v *= warp;
        const double flecks = (1 + std::sin(74 * u + std::cos(53 * v)) * std::cos(68 * v - 13 * u)) / 2;
        texture -= 0.9 * roughness * radius * flecks;
    }
    const double r2 = u * u + v * v;
    const double edge = std::max(0.0, 1 - r2);
    if (shape == "glint")
    {
        const double rays = std::exp(-125 * u * u) + std::exp(-240 * v * v);
        return texture * std::pow(edge, 2) * std::min(1.0, rays + 0.18 * std::pow(edge, 3));
    }
    if (shape == "haze")
    {
        const double bend = u - 0.24 * std::sin(4 * v + 0.6);
        return texture * std::pow(edge, 2) * std::exp(-3 * bend * bend) * (0.8 + 0.2 * std::sin(8 * u - 3 * v));
    }
    if (shape == "mist")
    {
        const double curl = u + 0.34 * std::sin(4.5 * v);
        const double wisps = 0.69 + 0.19 * std::sin(9 * curl + 4 * v) + 0.12 * std::cos(13 * v);
        return texture * std::pow(edge, 2) * std::exp(-1.8 * curl * curl) * wisps;
    }
    if (shape == "status-spread")
    {
        const double radius = std::sqrt(r2);
        const double angle = std::atan2(v, u);
        const double length = 0.81 + 0.13 * std::sin(7 * angle + 1.2);
        const double ray = 0.5 + 0.5 * std::cos(14 * angle + 0.75 * std::sin(5 * angle) - radius);
        const double falloff = std::max(0.0, 1 - radius / length);
        return texture * std::min(1.0, 0.27 * std::pow(edge, 5) + std::pow(ray, 3 + 8 * radius) * std::pow(falloff, 1.25));
    }
    if (shape == "fire-rim")
    {
        const double radius = std::sqrt(r2);
        const double angle = std::atan2(v, u);
        const double flame = 0.5 + 0.5 * std::sin(21 * angle + 0.9 * std::sin(9 * angle) - 19 * radius);
        const double bed = std::exp(-70 * std::pow(radius - 0.9, 2));
        const double tongues = std::pow(flame, 2.3) * std::exp(-37 * std::pow(radius - 0.86 - flame * 0.08, 2));
        const double floor = 0.2 + 0.22 * flame * (0.4 + 0.6 * radius);
        const double rim = std::min(1.0, (1 - radius) * 14);
        return texture * std::min(1.0, 0.6 * bed + 0.7 * tongues + floor) * rim;
    }
    if (shape == "frost")
    {
        const double radius = std::sqrt(r2);
        const double angle = std::atan2(v, u);
        const double spoke = 0.5 + 0.5 * std::cos(23 * angle + 1.3 * std::sin(7 * angle) + 2.2 * std::sin(11 * radius));
        const double reach = 0.92 + 0.06 * std::sin(9 * angle + 0.6);
        const double shard = std::pow(spoke, 2.2) * std::min(1.0, std::max(0.0, (reach - radius) * 14)) * (0.2 + 0.8 * radius);
        const double sheet = 0.3 * std::min(1.0, (0.99 - radius) * 25);
        return texture * std::min(1.0, std::max(0.0, sheet) + 0.85 * shard);
    }
    if (shape == "burst")
    {
        const double radius = std::sqrt(r2);
        const double angle = std::atan2(v, u);
        const double ray = 0.5 + 0.5 * std::cos(13 * angle + 1.7 * std::sin(5 * angle) + 4 * radius);
        const double rays = 1 - (0.25 + 0.55 * radius) * (1 - std::pow(ray, 1.5));
        const double rim = std::min(1.0, (1 - radius) * 7);
        return texture * std::min(1.0, (0.42 + 0.3 * radius) * rays + 0.4 * std::pow(edge, 3)) * rim;
    }
    if (shape == "void")
    {
        const double radius = std::sqrt(r2);
        const double angle = std::atan2(v, u);
        const double arm = 0.5 + 0.5 * std::cos(3 * angle + 7 * radius);
        const double rim = std::min(1.0, (1 - radius) * 9);
        return texture * 0.97 * (1 - 0.45 * radius * (1 - arm)) * rim;
    }
    if (shape == "gloom")
    {
        const double radius = std::sqrt(r2);
        const double angle = std::atan2(v, u);
        const double lobes = 0.82 + 0.18 * std::cos(3 * angle + 4 * radius);
        return texture * 0.92 * std::pow(edge, 1.3) * lobes;
    }
    if (shape == "flame")
    {
        const double height = (v + 1) / 2;
        const double width = std::pow(std::sin(HalfTurn * height), 0.47) * (1 - 0.78 * height);
        const double bend = height * (0.23 * std::sin(7 * height) + 0.16 * std::sin(14 * height));
        const double offset = width > 0 ? (u - bend) / width : 2;
        const double heat = std::max(0.0, 1 - offset * offset);
        return std::max(0.0, texture) * 0.86 * heat * std::min({1.0, height * 14, (1 - height) * 7});
    }
    return texture * std::pow(edge, 3);
}
} // namespace

float LightRoughnessLevel(float roughness)
{
    return std::isfinite(roughness) ? std::round(4 * std::max(0.0f, std::min(1.0f, roughness))) / 4 : 0.0f;
}

LightMask MakeLightMask(const std::string& pattern, float roughness)
{
    LightMask mask;
    if (!LightPatterns().count(pattern)) return mask;
    // Patterns with fine structure cover areas many metres across and need the detail.
    mask.Size = pattern == "fire-rim" || pattern == "frost" || pattern == "burst" || pattern == "void" ? 256
                : pattern == "status-spread"                                                            ? 128
                                                                                                        : 64;
    const double level = LightRoughnessLevel(roughness);
    const auto size = static_cast<std::size_t>(mask.Size);
    mask.Alpha.resize(size * size);
    for (std::size_t y = 0; y < size; ++y)
    {
        const double v = (static_cast<double>(y) + 0.5) * 2 / mask.Size - 1;
        for (std::size_t x = 0; x < size; ++x)
        {
            const double u = (static_cast<double>(x) + 0.5) * 2 / mask.Size - 1;
            const double alpha = LightAlpha(pattern, u, v, level);
            // As a typed array keeps Math.round(255 * alpha): nothing for what is not a number.
            mask.Alpha[y * size + x] = alpha > 0 ? static_cast<std::uint8_t>(std::min(255.0, std::floor(255 * alpha + 0.5))) : 0;
        }
    }
    return mask;
}

// Brush and barrier masks: packages/engine-core/src/runtime/brush-mask.ts and barrier-mask.ts.

namespace
{
/** hash01 of packages/engine-core/src/runtime/hash.ts. */
double Hash01(double a, double b)
{
    const double value = std::sin(a * 127.1 + b * 311.7) * 43758.5453;
    return value - std::floor(value);
}

/** A remainder that is never negative, as `((a % n) + n) % n` gives in JavaScript. */
double Remainder(double a, double n) { return std::fmod(std::fmod(a, n) + n, n); }

/** Smooth noise along a row that repeats after `cycles` steps. */
double Drift(double position, double cycles, double row)
{
    const double whole = std::floor(position);
    const double t = position - whole;
    const double ease = t * t * (3 - 2 * t);
    const double from = Hash01(Remainder(whole, cycles), row);
    const double to = Hash01(Remainder(whole + 1, cycles), row);
    return from + (to - from) * ease;
}

/** How near a point is to the nearest seam between cells, 0 on the seam. Repeats across U. */
double Seam(double u, double v, int columns, int rows, double wander)
{
    const double x = u * columns;
    const double y = v * rows;
    double nearest = std::numeric_limits<double>::infinity();
    double second = nearest;
    for (int dy = -1; dy <= 1; ++dy)
        for (int dx = -1; dx <= 1; ++dx)
        {
            const double cellX = std::floor(x) + dx;
            const double cellY = std::floor(y) + dy;
            const double wrapped = Remainder(cellX, columns);
            // Offset every other row, so even cells make a honeycomb and wandering ones make veins.
            const double px = cellX + 0.5 + (std::fmod(cellY, 2) != 0 ? 0.5 : 0) + wander * (Hash01(wrapped, cellY) - 0.5);
            const double py = cellY + 0.5 + wander * (Hash01(wrapped + 17, cellY + 5) - 0.5);
            const double distance = std::hypot(x - px, y - py);
            if (distance < nearest)
            {
                second = nearest;
                nearest = distance;
            }
            else if (distance < second)
                second = distance;
        }
    return second - nearest;
}

/** A byte as a typed array keeps `Math.round(255 * value)`, for a value from 0 to 1. */
std::uint8_t MaskByte(double value) { return static_cast<std::uint8_t>(std::min(255.0, std::floor(255 * std::max(0.0, value) + 0.5))); }
} // namespace

WrapMask MakeBrushMask(float roughness)
{
    WrapMask mask;
    mask.Width = 256;
    mask.Height = 64;
    const double level = LightRoughnessLevel(roughness);
    mask.Alpha.resize(static_cast<std::size_t>(mask.Width * mask.Height));
    for (int y = 0; y < mask.Height; ++y)
    {
        const double across = (y + 0.5) / mask.Height;
        // Neighbouring bristles share some of their weight, so the streaks have width.
        const double coarse = std::floor(across * 9);
        const double weight = 0.55 * Hash01(coarse, 7) + 0.45 * Hash01(y, 3);
        const double cycles = 3 + std::floor(4 * Hash01(coarse, 11));
        const double shift = 8 * Hash01(y, 5);
        const double side = std::min(across, 1 - across);
        for (int x = 0; x < mask.Width; ++x)
        {
            const double along = static_cast<double>(x) / mask.Width;
            const double lift = Drift(along * cycles + shift, cycles, coarse);
            const double fine = Drift(along * 24 + shift, 24, y);
            // A bristle prints where its pressure is above the level the roughness asks for.
            const double pressure = 0.6 * lift + 0.25 * weight + 0.15 * fine;
            const double printed = std::min(1.0, std::max(0.0, (pressure - 0.6 * level + 0.12) / 0.14));
            const double reach = 0.04 + level * (0.1 + 0.16 * Drift(along * 11 + 3, 11, 97));
            const double edge = std::min(1.0, side / reach);
            const double body = 1 - level * 0.45 * (1 - weight);
            mask.Alpha[static_cast<std::size_t>(y * mask.Width + x)] = MaskByte(body * (1 - level + level * printed) * edge);
        }
    }
    return mask;
}

WrapMask MakeBarrierMask(const std::string& surface)
{
    WrapMask mask;
    if (surface != "facets" && surface != "ripple" && surface != "crackle") return mask;
    mask.Width = 256;
    mask.Height = 128;
    mask.Alpha.resize(static_cast<std::size_t>(mask.Width * mask.Height));
    for (int y = 0; y < mask.Height; ++y)
    {
        const double v = (y + 0.5) / mask.Height;
        // Thin out toward the poles, where the wrap pinches.
        const double poles = std::min({1.0, 6 * v, 6 * (1 - v)});
        for (int x = 0; x < mask.Width; ++x)
        {
            const double u = (x + 0.5) / mask.Width;
            double alpha;
            if (surface == "facets")
            {
                // Plates: a bright line on every seam and a faint sheen across each plate.
                const double edge = Seam(u, v, 10, 6, 0);
                alpha = std::pow(std::max(0.0, 1 - edge / 0.07), 2) + 0.07;
            }
            else if (surface == "ripple")
            {
                const double wave = std::sin(2 * HalfTurn * (7 * v + 0.12 * std::sin(2 * HalfTurn * 3 * u)));
                alpha = 0.08 + 0.5 * std::pow(std::max(0.0, wave), 3);
            }
            else
            {
                // Veins: thin, uneven, and broken along their length.
                const double edge = Seam(u, v, 7, 4, 0.9);
                const double broken = 0.5 + 0.5 * std::sin(2 * HalfTurn * (9 * u + 5 * v));
                alpha = std::pow(std::max(0.0, 1 - edge / 0.045), 2) * (0.45 + 0.55 * broken);
            }
            mask.Alpha[static_cast<std::size_t>(y * mask.Width + x)] = MaskByte(std::min(1.0, alpha) * poles);
        }
    }
    return mask;
}

LinearColor PartShine(const PartView& part, const std::string& metals)
{
    // How much of a metal's specular colour each metals setting shows (Babylon's model-parts.ts).
    const float share = metals == "polished" ? 0.62f : metals == "reflective" ? 0.84f : 0.0f;
    if (!part.Metal || share <= 0) return {0, 0, 0, 1};
    return {part.Specular.R * share, part.Specular.G * share, part.Specular.B * share, 1};
}

const MeshData& UnitMesh(const std::string& key)
{
    static const MeshData none;
    const auto& meshes = UnitMeshes();
    const auto found = meshes.find(key);
    return found == meshes.end() ? none : found->second;
}

const std::vector<std::string>& UnitMeshKeys()
{
    static const std::vector<std::string> keys = [] {
        std::vector<std::string> names;
        for (const auto& entry : UnitMeshes()) names.push_back(entry.first);
        return names;
    }();
    return keys;
}

// Pose.

std::vector<PoseSample> PoseSamples(const ModelState& model, const std::vector<Contract::PoseLayer>& layers)
{
    std::vector<PoseSample> samples;
    const auto& regions = model.Regions;
    const bool masked = regions.size() > 1;
    std::vector<std::vector<float>> shares(layers.size(), std::vector<float>(regions.size(), 0.0f));
    for (std::size_t r = 0; r < regions.size(); ++r)
    {
        float showing = 1;
        for (std::size_t index = layers.size(); index-- > 0 && showing > 0.001f;)
        {
            const auto& layer = layers[index];
            if (layer.weight <= 0 || !model.TakeOf.count(layer.clip)) continue;
            // A masked layer covers its region only.
            if (!layer.mask.empty() && (layer.mask != regions[r] || !masked)) continue;
            shares[index][r] = layer.weight * showing;
            showing *= 1 - std::min(1.0f, layer.weight);
        }
    }
    // A share laid over what comes before it: its part of what the later layers leave.
    const auto blend = [&](std::size_t index, std::size_t r) {
        float later = 0;
        for (std::size_t above = index + 1; above < layers.size(); ++above) later += shares[above][r];
        return later < 1 - 1e-6f ? std::min(1.0f, shares[index][r] / (1 - later)) : 1.0f;
    };
    for (std::size_t index = 0; index < layers.size(); ++index)
    {
        const auto& layer = layers[index];
        const auto take = model.TakeOf.find(layer.clip);
        if (take == model.TakeOf.end()) continue;
        const auto length = model.Seconds.find(take->second);
        const double duration = length == model.Seconds.end() ? 0 : length->second;
        const auto seconds = static_cast<float>(layer.loop ? Repeat(std::max(0.0f, layer.seconds), duration > 0 ? duration : 1)
                                                           : std::min(duration, std::max(0.0, static_cast<double>(layer.seconds))));
        bool uniform = true;
        for (std::size_t r = 1; r < regions.size(); ++r) uniform = uniform && Close(shares[index][r], shares[index][0]);
        if (!masked || uniform)
        {
            if (shares[index][0] > 0) samples.push_back({take->second, "", true, seconds, shares[index][0], blend(index, 0)});
            continue;
        }
        for (std::size_t r = 0; r < regions.size(); ++r)
            if (shares[index][r] > 0) samples.push_back({take->second, regions[r], false, seconds, shares[index][r], blend(index, r)});
    }
    return samples;
}

// Stage.

Stage::Stage(const IModelSource& models) : Assets(models) {}

Contract::Hello Stage::Hello(const IModelSource& models, const std::vector<std::string>& features)
{
    Contract::Hello hello;
    hello.version = Contract::Version;
    hello.assets = models.Assets();
    hello.poseLayers = true;
    hello.features = features;
    return hello;
}

bool Stage::Load(const Contract::Stage& stage, Contract::Report& report, std::string& error)
{
    if (stage.version != Contract::Version)
    {
        error = "Stage contract " + stage.version + " is not " + Contract::Version + ".";
        return false;
    }
    Spec = stage;
    Ready = true;
    ModelStates.clear();
    NodeModels.clear();
    Images.clear();
    for (const auto& texture : stage.textures) Images[texture.id] = texture;
    Shown = Scene();
    Light();
    BuildStatics();
    Contract::Models models;
    models.models = stage.models;
    return Prepare(models, report, error);
}

namespace
{
/**
 * The edge of the rigid part a request asks for, as engine-core rig/bone-edges.ts measures it: the
 * bound vertex farthest along the axis is the tip, and the one nearest `innerFraction` of the way
 * from the bone to the tip the inner end. False when no vertex reaches forward along the axis.
 */
bool MeasureEdge(const std::vector<UeVector>& bound, const Contract::EdgeRequest& asked, Contract::BoneEdge& out)
{
    if (asked.axis != "x" && asked.axis != "y" && asked.axis != "z") return false;
    // The bone's glTF X, Y and Z are Unreal's X, Z and Y, as ToUeBonePoint places a point.
    std::vector<GameVector> points;
    points.reserve(bound.size());
    for (const UeVector& point : bound) points.push_back({point.X / UnitsPerMetre, point.Z / UnitsPerMetre, point.Y / UnitsPerMetre});
    const auto along = [&](const GameVector& point) { return asked.axis == "x" ? point.x : asked.axis == "y" ? point.y : point.z; };
    std::size_t tip = points.size();
    for (std::size_t index = 0; index < points.size(); ++index)
        if (tip == points.size() || along(points[index]) > along(points[tip])) tip = index;
    if (tip == points.size() || along(points[tip]) <= 0) return false;
    const GameVector target = points[tip] * asked.innerFraction;
    const auto distance = [&](const GameVector& point) {
        const GameVector apart = point - target;
        return apart.x * apart.x + apart.y * apart.y + apart.z * apart.z;
    };
    std::size_t inner = 0;
    for (std::size_t index = 0; index < points.size(); ++index)
        if (distance(points[index]) < distance(points[inner])) inner = index;
    const auto game = [](const GameVector& point) {
        return Contract::Vec3{static_cast<float>(point.x), static_cast<float>(point.y), static_cast<float>(point.z)};
    };
    out = {asked.bone, game(points[inner]), game(points[tip])};
    return true;
}
} // namespace

bool Stage::Prepare(const Contract::Models& asked, Contract::Report& report, std::string& error)
{
    if (!Ready)
    {
        error = "Load a stage before its models.";
        return false;
    }
    report.models.clear();
    for (const Contract::Model& spec : asked.models)
    {
        Json::Writer writer;
        Contract::WriteValue(writer, spec);
        std::string key = writer.Take();
        const auto kept = ModelStates.find(spec.id);
        if (kept != ModelStates.end() && kept->second.Key == key)
        {
            report.models.push_back(kept->second.Report);
            continue;
        }
        if (kept != ModelStates.end())
        {
            // The copies of a replaced model leave with it.
            for (auto node = NodeModels.begin(); node != NodeModels.end();)
                node = node->second == spec.id ? NodeModels.erase(node) : std::next(node);
            ModelStates.erase(kept);
        }
        ModelState model;
        model.Spec = spec;
        model.Key = std::move(key);
        ModelAsset asset;
        const std::string file = BakedKey(spec.url);
        model.StandIn = file.empty() || !Assets.Describe(file, asset);
        UeVector min, max;
        if (model.StandIn)
        {
            // A grey cylinder 0.8 m across and 1.8 m tall stands on the origin at any scale.
            min = {-40, -40, 0};
            max = {40, 40, 180};
        }
        else
        {
            min = Times(asset.Min, spec.scale);
            max = Times(asset.Max, spec.scale);
        }
        model.Lift = spec.keepOrigin ? 0 : -min.Z;
        model.Regions.push_back("");
        for (const auto& mask : spec.masks) model.Regions.push_back(mask.name);
        if (!model.StandIn)
        {
            static const std::set<std::string> shapes = {"box", "sphere", "cylinder", "cone", "dome", "octahedron"};
            for (const auto& part : spec.parts)
            {
                if (part.bone.empty()) continue;
                PartView view;
                view.Bone = part.bone;
                view.Mesh = "shape " + (shapes.count(part.shape) ? part.shape : std::string("box"));
                view.Location = ToUeBonePoint(part.center);
                view.Rotation = ToUeBoneRotator(part.yaw, part.pitch, part.roll);
                view.Scale = ToUeScale(part.size);
                view.Color = HexColor(part.color);
                view.Glow = Clamp01(part.glow);
                view.Metal = !part.specular.empty();
                if (view.Metal) view.Specular = HexColor(part.specular);
                view.Power = std::max(1.0f, part.power);
                model.Parts.push_back(std::move(view));
            }
            for (const auto& paint : spec.paints)
                model.Paints.push_back({paint.mesh, HexColor(paint.color), Clamp01(paint.glow)});
        }
        model.Report.id = spec.id;
        for (const auto& clip : model.StandIn ? std::vector<Contract::Clip>() : asset.Clips)
        {
            if (!spec.everyTake && std::find(spec.takes.begin(), spec.takes.end(), clip.name) == spec.takes.end()) continue;
            if (model.TakeOf.count(clip.name)) continue;
            model.TakeOf[clip.name] = clip.name;
            model.Seconds[clip.name] = clip.seconds;
            model.Report.clips.push_back(clip);
        }
        for (const auto& alias : spec.aliases)
        {
            if (!model.TakeOf.count(alias.take) || model.TakeOf.count(alias.name)) continue;
            model.TakeOf[alias.name] = alias.take;
            model.Report.clips.push_back({alias.name, model.Seconds[alias.take]});
        }
        if (!model.StandIn)
            for (const auto& edge : spec.edges)
            {
                std::vector<UeVector> bound;
                Contract::BoneEdge measured;
                if (Assets.BoundVertices(file, edge.bone, bound) && MeasureEdge(bound, edge, measured))
                    model.Report.edges.push_back(std::move(measured));
            }
        model.Report.box.foot = 0;
        model.Report.box.head = static_cast<float>((max.Z - min.Z) / UnitsPerMetre);
        // Turned by ImportYaw, the imported X runs across the game's X and the imported Y along its Z.
        model.Report.box.halfWidth = static_cast<float>((max.X - min.X) / 2 / UnitsPerMetre);
        model.Report.box.halfDepth = static_cast<float>((max.Y - min.Y) / 2 / UnitsPerMetre);
        // Copies for every node that can show the model at once, made before the match.
        model.Made = std::max(1, spec.instances);
        for (std::int32_t copy = model.Made; copy-- > 0;) model.Free.push_back(copy);
        report.models.push_back(model.Report);
        ModelStates[spec.id] = std::move(model);
    }
    error.clear();
    return true;
}

void Stage::Warm(const Contract::Warm& warm)
{
    for (const auto& texture : warm.textures) Images[texture.id] = texture;
}

void Stage::SetOptions(const Contract::Options& options)
{
    const bool relight = Ready && (options.grading != Settings.grading || options.shadows != Settings.shadows ||
                                   options.rimLight != Settings.rimLight || options.postProcessing != Settings.postProcessing ||
                                   options.antialiasing != Settings.antialiasing);
    Settings = options;
    if (relight) Light();
}

void Stage::Light()
{
    const auto& environment = Spec.environment;
    const auto& lighting = environment.lighting;
    const auto& levels = Levels(lighting.levels, Settings.grading);
    // Rim light, bloom and vignette follow the grade, but a feature the player turned on still
    // shows without one (battle-lighting.ts).
    const std::string accentGrading = Settings.grading == "off" ? "weak" : Settings.grading;
    const auto& accents = Levels(lighting.levels, accentGrading);
    Lights.Background = HexColor(environment.background);
    Lights.Sun.Direction = Direction(lighting.sun.direction, {0, -1, 0});
    Lights.Sun.Color = Rgb(lighting.sun.color);
    Lights.Sun.Intensity = levels.sunIntensity;
    Lights.Sun.Enabled = true;
    Lights.Rim.Direction = Direction(lighting.rim.direction, {0, 0, 1});
    Lights.Rim.Color = Rgb(lighting.rim.color);
    Lights.Rim.Intensity = accents.rimIntensity;
    Lights.Rim.Enabled = accents.rimIntensity > 0 && Settings.rimLight;
    Lights.Exposure = levels.exposure > 0 ? levels.exposure : 1;
    Lights.Contrast = levels.contrast > 0 ? levels.contrast : 1;
    Lights.Saturation = static_cast<float>(std::max(0.0, 1 + levels.saturation / 100.0));
    Lights.ToneMapping = levels.toneMapping;
    Lights.Bloom = Settings.postProcessing ? accents.bloomWeight : 0;
    Lights.Vignette = Settings.postProcessing ? accents.vignetteWeight : 0;
    Lights.Antialiasing = Settings.antialiasing;
    Lights.FillSky = Rgb(lighting.fill.color, levels.fillIntensity);
    Lights.FillGround = Rgb(lighting.fill.ground, levels.fillIntensity);
    Lights.Shadows = environment.shadow.enabled && Settings.shadows != "off";
    Lights.ShadowDarkness = environment.shadow.enabled ? environment.shadow.darkness : 1;
    Lights.Fog = environment.fog.enabled;
    Lights.FogColor = Rgb(environment.fog.color);
    Lights.FogStart = environment.fog.start * UnitsPerMetre;
    Lights.FogEnd = environment.fog.end * UnitsPerMetre;
}

void Stage::BuildStatics()
{
    StaticViews.clear();
    for (const auto& ground : Spec.grounds)
    {
        StaticView view;
        view.Id = ground.id;
        const double length = ground.length > 0 ? ground.length : ground.size;
        const int tiles = std::max(1, ground.subdivisions);
        const int side = tiles + 1;
        const bool textured = !ground.textureUrl.empty();
        const double repeatU = textured ? ground.textureRepeat : 1;
        const double repeatV = textured && ground.size > 0 ? ground.textureRepeat * length / ground.size : 1;
        GameMesh mesh;
        // Rows from -Z to +Z and columns from -X to +X, as the contract lists vertices.
        for (int z = 0; z < side; ++z)
            for (int x = 0; x < side; ++x)
            {
                const auto index = static_cast<std::size_t>(z * side + x);
                const double u = static_cast<double>(x) / tiles, v = static_cast<double>(z) / tiles;
                const double height = index < ground.heights.size() ? ground.heights[index] : 0;
                mesh.Positions.push_back({ground.centerX + (u - 0.5) * ground.size, ground.y + height, ground.centerZ + (v - 0.5) * length});
                mesh.Coords.push_back({static_cast<float>(u * repeatU), static_cast<float>(v * repeatV)});
                if (!ground.vertexColors.empty())
                    mesh.Colors.push_back(3 * index + 2 < ground.vertexColors.size()
                                              ? LinearColor{SrgbToLinear(ground.vertexColors[3 * index]),
                                                            SrgbToLinear(ground.vertexColors[3 * index + 1]),
                                                            SrgbToLinear(ground.vertexColors[3 * index + 2]), 1}
                                              : LinearColor{});
                if (x == tiles || z == tiles) continue;
                const int at = z * side + x;
                mesh.Triangles.insert(mesh.Triangles.end(), {at, at + side, at + 1, at + 1, at + side, at + side + 1});
            }
        SharedNormals(mesh);
        StaticPart part;
        part.Own = ToUe(mesh);
        part.Color = ground.color.empty() ? LinearColor{} : HexColor(ground.color);
        part.VertexColors = !ground.vertexColors.empty();
        part.ReceiveShadows = ground.receiveShadows;
        part.TextureAsset = textured ? BakedKey(ground.textureUrl) : "";
        view.Parts.push_back(std::move(part));
        StaticViews.push_back(std::move(view));
    }
    for (const auto& group : Spec.instances)
    {
        StaticView view;
        view.Id = group.id;
        for (const auto& item : group.items)
        {
            StaticPart part;
            part.Mesh = group.mesh == "box" ? "block" : "rock";
            part.Location = ToUePoint(item.position);
            part.Rotation = ToUeRotator(item.yaw);
            part.Scale = ToUeScale(item.size);
            part.Color = HexColor(group.color);
            part.CastShadows = part.ReceiveShadows = true;
            view.Parts.push_back(std::move(part));
        }
        StaticViews.push_back(std::move(view));
    }
}

std::int32_t Stage::TakeCopy(ModelState& model, std::int32_t node)
{
    const auto held = model.CopyOf.find(node);
    if (held != model.CopyOf.end()) return held->second;
    std::int32_t copy;
    if (model.Free.empty()) copy = model.Made++;
    else
    {
        copy = model.Free.back();
        model.Free.pop_back();
    }
    model.CopyOf[node] = copy;
    return copy;
}

void Stage::GiveCopy(ModelState& model, std::int32_t node)
{
    const auto held = model.CopyOf.find(node);
    if (held == model.CopyOf.end()) return;
    model.Free.push_back(held->second);
    model.CopyOf.erase(held);
}

void Stage::PoseNode(const ModelState& model, const Contract::Node& node, NodeView& view) const
{
    view.Location = ToUePoint(node.position);
    view.Rotation = ToUeRotator(node.yaw, node.pitch, node.roll);
    // The node's own scale is about its origin, after the model's: the lift grows with it.
    const double scale = node.scale > 0 ? node.scale : 1;
    view.Scale = model.Spec.scale * scale;
    view.Lift = model.Lift * scale;
    view.Posed = node.posed;
    if (node.posed) view.Pose = PoseSamples(model, node.pose);
    view.Tinted = !node.tint.empty();
    if (view.Tinted) view.Tint = HexColor(node.tint);
    view.Opacity = Clamp01(node.opacity);
    view.Hidden = view.Opacity <= 0;
    view.FlashAmount = Clamp01(node.flashAmount);
    if (view.FlashAmount > 0) view.Flash = HexColor(node.flashColor);
    view.TextureOffset = {node.textureOffset.u, node.textureOffset.v};
}

void Stage::Present(const Contract::Frame& frame)
{
    if (!Ready) return;
    Last = frame;
    const int number = Shown.Frame + 1;
    Shown = Scene();
    Shown.Frame = number;

    Eye = frame.camera.eye;
    auto& camera = Shown.Camera;
    camera.Location = ToUePoint(frame.camera.eye);
    const UeVector look = ToUePoint(frame.camera.look);
    camera.Rotation = LookRotator({look.X - camera.Location.X, look.Y - camera.Location.Y, look.Z - camera.Location.Z});
    camera.VerticalFov = Spec.lens.fov;
    camera.Near = Spec.lens.near_ * UnitsPerMetre;
    camera.Far = Spec.lens.far_ * UnitsPerMetre;
    Right = RotateUe(camera.Rotation, {0, 1, 0});
    Up = RotateUe(camera.Rotation, {0, 0, 1});

    Shown.FogStart = frame.fogged ? frame.fogStart * UnitsPerMetre : Lights.FogStart;
    Shown.FogEnd = frame.fogged ? frame.fogEnd * UnitsPerMetre : Lights.FogEnd;

    // A static the frame leaves out is back where the stage put it.
    for (StaticView& view : StaticViews)
    {
        view.Offset = {};
        for (const auto& place : frame.statics)
            if (place.id == view.Id) view.Offset = ToUePoint(place.offset);
    }

    std::set<std::int32_t> seen;
    for (const Contract::Node& node : frame.nodes)
    {
        const auto found = ModelStates.find(node.model);
        if (found == ModelStates.end()) continue;
        ModelState& model = found->second;
        const auto before = NodeModels.find(node.id);
        if (before != NodeModels.end() && before->second != node.model)
        {
            const auto old = ModelStates.find(before->second);
            if (old != ModelStates.end()) GiveCopy(old->second, node.id);
        }
        NodeModels[node.id] = node.model;
        seen.insert(node.id);
        NodeView view;
        view.Id = node.id;
        view.Model = node.model;
        view.Asset = model.StandIn ? "" : BakedKey(model.Spec.url);
        view.Visible = node.visible;
        view.Copy = TakeCopy(model, node.id);
        if (node.visible) PoseNode(model, node, view);
        Shown.Nodes.push_back(std::move(view));
    }
    for (auto node = NodeModels.begin(); node != NodeModels.end();)
    {
        if (seen.count(node->first))
        {
            ++node;
            continue;
        }
        const auto model = ModelStates.find(node->second);
        if (model != ModelStates.end()) GiveCopy(model->second, node->first);
        node = NodeModels.erase(node);
    }
}

void Stage::Draw(const IPoseSource* pose)
{
    if (!Ready) return;
    Shown.Draws.clear();
    Shown.Counts.clear();
    for (const auto& draw : Last.veils) Veil(draw);
    for (const auto& draw : Last.rings) Ring(draw);
    for (const auto& draw : Last.discs) GroundMark(draw.center, draw.radius, draw.yaw, draw.ink, "discs", 1);
    for (const auto& draw : Last.blobs) Blob(draw);
    for (const auto& draw : Last.sectors) Sector(draw);
    for (const auto& draw : Last.polylines) Polyline(draw);
    for (const auto& draw : Last.shapes) Shape(draw, pose);
    for (const auto& draw : Last.sprites) Sprite(draw);
    for (const auto& draw : Last.beams) Beam(draw);
    for (const auto& draw : Last.bars) Bar(draw);
    for (const auto& draw : Last.trails) Trail(draw, pose);
    for (const auto& draw : Last.labels) Label(draw);
}

Contract::Poses Stage::Poses(const IPoseSource& pose) const
{
    Contract::Poses poses;
    for (const auto& asked : Last.bones)
    {
        UeVector origin, x, y, z;
        if (!pose.BonePoint(asked.node, asked.bone, {}, origin) ||
            !pose.BonePoint(asked.node, asked.bone, ToUeBonePoint({1, 0, 0}), x) ||
            !pose.BonePoint(asked.node, asked.bone, ToUeBonePoint({0, 1, 0}), y) ||
            !pose.BonePoint(asked.node, asked.bone, ToUeBonePoint({0, 0, 1}), z))
            continue;
        const Contract::Vec3 at = FromUePoint(origin);
        const auto axis = [&](const UeVector& end) {
            const Contract::Vec3 to = FromUePoint(end);
            return Contract::Vec3{to.x - at.x, to.y - at.y, to.z - at.z};
        };
        poses.bones.push_back({asked.node, asked.bone, at, axis(x), axis(y), axis(z)});
    }
    return poses;
}

DrawItem& Stage::Add(const char* kind)
{
    Shown.Draws.emplace_back();
    Shown.Draws.back().Kind = kind;
    ++Shown.Counts[kind];
    return Shown.Draws.back();
}

UeRotator Stage::Facing(double roll) const
{
    return {Shown.Camera.Rotation.Pitch, Shown.Camera.Rotation.Yaw, -roll * DegreesPerRadian};
}

namespace
{
void Paint(DrawItem& item, const Contract::Ink& ink, double scale = 1)
{
    item.Color = HexColor(ink.color, Clamp01(ink.opacity * scale));
    item.Blend = ink.add ? BlendMode::Additive : BlendMode::Translucent;
}

/** Brush the item on as one dry stroke along its U (`MakeBrushMask`). */
void Brush(DrawItem& item, float roughness)
{
    item.Mask = "brush";
    item.MaskOf = MaskKind::Brush;
    item.MaskRoughness = LightRoughnessLevel(roughness);
}

/** Corners `a b c d` of a quad, wound as Unity winds the triangles (a, b, c) and (b, d, c). */
void Strip(GameMesh& mesh, std::int32_t at)
{
    mesh.Triangles.insert(mesh.Triangles.end(), {at, at + 1, at + 2, at + 1, at + 3, at + 2});
}
} // namespace

void Stage::Ring(const Contract::Ring& draw)
{
    DrawItem& item = Add("rings");
    const double width = draw.thickness > 0 ? draw.thickness : Hairline;
    const double inner = std::max(0.0, draw.radius - width / 2);
    const double outer = draw.radius + width / 2;
    constexpr int segments = 64;
    GameMesh band;
    for (int i = 0; i <= segments; ++i)
    {
        const double angle = i * 2 * HalfTurn / segments;
        const GameVector direction{std::sin(angle), 0, std::cos(angle)};
        band.Positions.push_back(direction * inner);
        band.Positions.push_back(direction * outer);
        band.Coords.push_back({static_cast<float>(i) / segments, 0});
        band.Coords.push_back({static_cast<float>(i) / segments, 1});
        if (i < segments) Strip(band, 2 * i);
    }
    band.Normals.assign(band.Positions.size(), {0, 1, 0});
    item.Own = ToUe(band);
    item.Built = "ring " + Number(inner) + "/" + Number(outer);
    item.Location = ToUePoint(draw.center);
    Paint(item, draw.ink);
    // A band with a roughness is brushed on: the stroke runs once around the circle.
    if (draw.thickness > 0 && draw.ink.roughness >= 0) Brush(item, draw.ink.roughness);
}

void Stage::GroundMark(const Contract::Vec3& center, double radius, double yaw, const Contract::Ink& ink, const char* kind, float scale)
{
    DrawItem& item = Add(kind);
    const bool blob = std::string(kind) == "blobs";
    // A patterned or textured disc is the square around its radius, shaped by its mask.
    const bool shaped = !ink.pattern.empty() || (!blob && !ink.texture.empty());
    item.Mesh = shaped ? "ground square" : blob ? "soft disc" : "disc";
    item.Location = ToUePoint(center);
    item.Rotation = ToUeRotator(yaw);
    item.Scale = ToUeScale({static_cast<float>(radius), 1, static_cast<float>(radius)});
    Paint(item, ink, scale);
    if (shaped) Shine(item, ink);
}

void Stage::Shine(DrawItem& item, const Contract::Ink& ink) const
{
    if (!ink.pattern.empty())
    {
        item.Mask = ink.pattern;
        item.MaskRoughness = LightRoughnessLevel(ink.roughness);
    }
    // The image shapes it in place of the mask once the engine has it.
    const auto image = ink.texture.empty() ? Images.end() : Images.find(ink.texture);
    if (image == Images.end()) return;
    item.Image = BakedKey(image->second.url);
    item.ImageLuminance = image->second.mask == "luminance";
}

void Stage::Blob(const Contract::Blob& draw)
{
    // With sun shadows a blob only darkens close contact, a halo of light under the body.
    if (Lights.Shadows)
    {
        if (draw.contact <= 0 || draw.ink.opacity <= 0) return;
        Contract::Ink contact = draw.ink;
        contact.pattern = "halo";
        contact.texture.clear();
        GroundMark(draw.center, draw.radius, 0, contact, "blobs", draw.contact);
        return;
    }
    if (!draw.ink.pattern.empty())
    {
        // A blob of its own is the soft disc whatever its ink asks.
        Contract::Ink plain = draw.ink;
        plain.pattern.clear();
        GroundMark(draw.center, draw.radius, 0, plain, "blobs", 1);
        return;
    }
    GroundMark(draw.center, draw.radius, 0, draw.ink, "blobs", 1);
}

void Stage::Sector(const Contract::Sector& draw)
{
    DrawItem& item = Add("sectors");
    constexpr int segments = 32;
    GameMesh wedge;
    wedge.Positions.push_back({});
    for (int i = 0; i <= segments; ++i)
    {
        const double angle = -draw.halfAngle + 2.0 * draw.halfAngle * i / segments;
        wedge.Positions.push_back({std::sin(angle), 0, std::cos(angle)});
        if (i < segments) wedge.Triangles.insert(wedge.Triangles.end(), {0, i + 1, i + 2});
    }
    wedge.Normals.assign(wedge.Positions.size(), {0, 1, 0});
    item.Own = ToUe(wedge);
    item.Built = "sector " + Number(draw.halfAngle);
    item.Location = ToUePoint(draw.center);
    item.Rotation = ToUeRotator(draw.yaw);
    item.Scale = ToUeScale({draw.radius, 1, draw.radius});
    Paint(item, draw.ink);
}

void Stage::Polyline(const Contract::Polyline& draw)
{
    const auto& points = draw.points;
    if (points.size() < 2) return;
    const auto& offsets = draw.offsets;
    const bool hairline = draw.width <= 0 && offsets.empty();
    const int length = static_cast<int>(points.size());
    const int count = length + (draw.closed ? 1 : 0);
    const auto Point = [&](int index) { return Game(points[static_cast<std::size_t>(index % length)]); };
    const auto Neighbour = [&](int index) {
        return draw.closed ? Point((index + length) % length) : Point(std::min(length - 1, std::max(0, index)));
    };
    const GameVector eye = Game(Eye);
    GameMesh ribbon;
    for (int index = 0; index < count; ++index)
    {
        const GameVector at = Point(index);
        GameVector offset;
        if (!offsets.empty()) offset = Game(offsets[static_cast<std::size_t>(index % length)]);
        else
        {
            const GameVector along = Neighbour(index + 1) - Neighbour(index - 1);
            if (hairline)
            {
                // A hairline turns its width toward the camera, so it shows from any side.
                const GameVector across = Cross(along, eye - at);
                offset = Dot(across, across) > 1e-12 ? Normalized(across) * (Hairline / 2) : GameVector{};
            }
            else
            {
                // A wide line lies flat: each point spreads sideways along the ground.
                const double reach = draw.width / 2 / std::max(1e-6, std::hypot(along.x, along.z));
                offset = {along.z * reach, 0, -along.x * reach};
            }
        }
        ribbon.Positions.push_back(at + offset);
        ribbon.Positions.push_back(at - offset);
        if (index + 1 < count) Strip(ribbon, 2 * index);
    }
    DrawItem& item = Add("polylines");
    item.Own = ToUe(ribbon);
    Paint(item, draw.ink);
}

void Stage::Shape(const Contract::Shape& draw, const IPoseSource* pose)
{
    if (!draw.socketBone.empty())
    {
        // A shape hung on a bone moves with the pose: its place is in the bone's own space.
        UeVector origin;
        if (!pose || !pose->BonePoint(draw.socketNode, draw.socketBone, {}, origin)) return;
    }
    static const std::set<std::string> shapes = {"box", "sphere", "cylinder", "cone", "dome", "octahedron"};
    const std::string kind = shapes.count(draw.shape) ? draw.shape : "sphere";
    const std::string surface = draw.surface.empty() ? "lit" : draw.surface;
    DrawItem& item = Add("shapes");
    item.Mesh = "shape " + kind;
    Paint(item, draw.ink);
    if (surface == "flat") item.TwoSided = false;
    else if (surface == "shell") item.Surface = SurfaceKind::Shell;
    else if (surface == "facets" || surface == "ripple" || surface == "crackle")
    {
        // A skin of patterned light, wrapped once around the shape's upright axis.
        item.Mesh = "shape " + kind + " skin";
        item.Mask = surface;
        item.MaskOf = MaskKind::Skin;
    }
    else
    {
        const bool opaque = draw.ink.opacity >= 0.999f;
        item.Surface = SurfaceKind::Lit;
        item.Blend = opaque ? BlendMode::Opaque : BlendMode::Translucent;
        item.TwoSided = false;
        item.CastShadows = opaque && Lights.Shadows;
    }
    item.SocketNode = draw.socketBone.empty() ? -1 : draw.socketNode;
    item.SocketBone = draw.socketBone;
    const bool hung = !draw.socketBone.empty();
    item.Location = hung ? ToUeBonePoint(draw.center) : ToUePoint(draw.center);
    item.Rotation = hung ? ToUeBoneRotator(draw.yaw, draw.pitch, draw.roll) : ToUeRotator(draw.yaw, draw.pitch, draw.roll);
    item.Scale = ToUeScale(draw.size);
}

void Stage::Sprite(const Contract::Sprite& draw)
{
    DrawItem& item = Add("sprites");
    item.Mesh = "screen square";
    item.Location = ToUePoint(draw.center);
    item.Rotation = Facing(draw.rotation);
    item.Scale = ToUeScale({draw.width, draw.height, 1});
    Paint(item, draw.ink);
    Shine(item, draw.ink);
}

void Stage::Beam(const Contract::Beam& draw)
{
    const GameVector from = Game(draw.from), to = Game(draw.to);
    const double length = Length(to - from);
    if (length < 0.001) return;
    DrawItem& item = Add("beams");
    item.Mesh = "shape cylinder";
    item.TwoSided = false;
    item.Location = Ue((from + to) * 0.5);
    item.Rotation = UpRotator(UeAxes(to - from));
    item.Scale = ToUeScale({draw.width, static_cast<float>(length), draw.width});
    Paint(item, draw.ink);
}

void Stage::Bar(const Contract::Bar& draw)
{
    // The meter the browser drivers paint on a 256 x 32 canvas (engine-core bar-painter.ts),
    // painted here pixel for pixel and shown as a picture on a quad that faces the camera.
    constexpr int width = 256, height = 32, pad = 2;
    std::vector<std::uint8_t> canvas(static_cast<std::size_t>(width * height * 4), 0);
    const auto Fill = [&](double x, double y, double w, double h, const std::string& color, double alpha) {
        int rgba[4];
        // A colour the canvas cannot read leaves the fill style, and so the picture, as it was.
        if (!HexBytes(color, rgba)) return;
        const double a = alpha * rgba[3] / 255;
        const int left = std::max(0, static_cast<int>(x)), right = std::min(width, static_cast<int>(x + w));
        const int top = std::max(0, static_cast<int>(y)), bottom = std::min(height, static_cast<int>(y + h));
        for (int row = top; row < bottom; ++row)
            for (int column = left; column < right; ++column)
            {
                // Source over, as a canvas lays a fill on what is there.
                std::uint8_t* pixel = &canvas[static_cast<std::size_t>((row * width + column) * 4)];
                const double under = pixel[3] / 255.0 * (1 - a), cover = a + under;
                for (int channel = 0; channel < 3; ++channel)
                    pixel[channel] = static_cast<std::uint8_t>(
                        cover > 0 ? std::floor((rgba[channel] * a + pixel[channel] * under) / cover + 0.5) : 0);
                pixel[3] = static_cast<std::uint8_t>(std::floor(cover * 255 + 0.5));
            }
    };
    const double max = draw.max > 0 ? draw.max : 1;
    const double inner = width - 2 * pad, fillHeight = height - 2 * pad;
    const double hpWidth = std::round(inner * draw.hp / max);
    Fill(0, 0, width, height, "#191c22", 1);
    Fill(pad, pad, inner, fillHeight, "#363e46", 1);
    Fill(pad, pad, hpWidth, fillHeight, draw.ally ? "#8fd34d" : "#ed644d", 1);
    if (draw.barrier > 0)
    {
        const double filled = std::round(inner * (draw.hp + draw.barrier) / max);
        Fill(pad + hpWidth, pad, std::max(1.0, filled - hpWidth), fillHeight, "#77ecf3", 1);
    }
    // What was just lost stays white past the health and the barrier while it drains.
    if (draw.trail > draw.hp)
    {
        const double from = std::round(inner * std::min(max, static_cast<double>(draw.hp + draw.barrier)) / max);
        const double to = std::round(inner * std::min(max, static_cast<double>(draw.trail + draw.barrier)) / max);
        if (to > from) Fill(pad + from, pad, to - from, fillHeight, "#f4f7f8", 1);
    }
    if (draw.segment > 0)
        for (double hp = draw.segment; hp < max; hp += draw.segment)
            Fill(pad + std::round(inner * hp / max), pad, 2, fillHeight, "#12171b", 0.78);
    for (std::size_t row = 0; row < draw.bottom.size(); ++row)
        Fill(0, height - (static_cast<double>(row) + 1) * pad, width, pad, draw.bottom[row], 1);
    if (!draw.top.empty()) Fill(0, 0, width, pad, draw.top, 1);

    DrawItem& item = Add("bars");
    item.Mesh = "screen square";
    item.Built = "bar " + std::string(draw.ally ? "ally/" : "foe/") + Number(draw.hp) + "/" + Number(draw.max) + "/" +
                 Number(draw.barrier) + "/" + Number(draw.segment) + "/" + Number(draw.trail) + "/" + draw.top;
    for (const auto& color : draw.bottom) item.Built += "/" + color;
    // The canvas's top row first; the quad's V runs up from its foot.
    item.Painted.reserve(canvas.size());
    for (int row = height - 1; row >= 0; --row)
        item.Painted.insert(item.Painted.end(), canvas.begin() + row * width * 4, canvas.begin() + (row + 1) * width * 4);
    item.PaintedWidth = width;
    item.PaintedHeight = height;
    item.Color = {1, 1, 1, 1};
    item.Location = ToUePoint(draw.anchor);
    item.Rotation = Facing();
    item.Scale = ToUeScale({draw.width, draw.thickness, 1});
}
void Stage::Veil(const Contract::Veil& draw)
{
    const int columns = draw.columns, rows = draw.rows;
    if (columns <= 0 || rows <= 0) return;
    constexpr double lift = 0.1;
    GameMesh sheet;
    for (int id = 0; id < columns * rows; ++id)
    {
        const auto at = static_cast<std::size_t>(id);
        sheet.Positions.push_back({draw.minX + (id % columns + 0.5) * draw.cell, (at < draw.heights.size() ? draw.heights[at] : 0) + lift,
                                   draw.minZ + (id / columns + 0.5) * draw.cell});
        sheet.Colors.push_back({1, 1, 1, at < draw.shade.size() ? draw.shade[at] : 0});
    }
    for (int r = 0; r + 1 < rows; ++r)
        for (int c = 0; c + 1 < columns; ++c)
        {
            const int a = r * columns + c;
            sheet.Triangles.insert(sheet.Triangles.end(), {a, a + columns, a + 1, a + 1, a + columns, a + columns + 1});
        }
    DrawItem& item = Add("veils");
    item.Own = ToUe(sheet);
    item.Built = "veil " + std::to_string(draw.version);
    item.Color = HexColor(draw.color);
}

void Stage::Trail(const Contract::Trail& draw, const IPoseSource* pose)
{
    MeshData strip;
    const LinearColor inner = HexColor(draw.innerColor), outer = HexColor(draw.outerColor);
    const auto Lay = [&](const UeVector& from, const UeVector& to, float alpha, float along) {
        strip.Positions.push_back(from);
        strip.Positions.push_back(to);
        strip.Colors.push_back({inner.R, inner.G, inner.B, Clamp01(draw.innerOpacity * alpha)});
        strip.Colors.push_back({outer.R, outer.G, outer.B, Clamp01(draw.outerOpacity * alpha)});
        strip.Coords.push_back({along, 0});
        strip.Coords.push_back({along, 1});
    };
    // The live edge of the posed bone, so the strip touches what leaves it.
    UeVector headInner, headOuter;
    if (!draw.headBone.empty() && pose && pose->BonePoint(draw.headNode, draw.headBone, ToUeBonePoint(draw.headInner), headInner) &&
        pose->BonePoint(draw.headNode, draw.headBone, ToUeBonePoint(draw.headOuter), headOuter))
        Lay(headInner, headOuter, draw.headAlpha, draw.headAlong);
    for (const auto& row : draw.rows) Lay(ToUePoint(row.inner), ToUePoint(row.outer), row.alpha, row.along);
    const auto count = static_cast<std::int32_t>(strip.Positions.size() / 2);
    if (count < 2) return;
    // Unity's (a, b, c) (c, b, d) of each step, in Unreal's order.
    for (std::int32_t step = 0; step + 1 < count; ++step)
    {
        const std::int32_t at = 2 * step;
        strip.Triangles.insert(strip.Triangles.end(), {at, at + 2, at + 1, at + 2, at + 3, at + 1});
    }
    DrawItem& item = Add("trails");
    item.Own = std::move(strip);
    item.Blend = !draw.rampKey.empty() && draw.ramp.size() >= 4 ? BlendMode::Additive : BlendMode::Translucent;
    item.Color = {1, 1, 1, 1};
    // The brush breaks the strip up, along the stroke as each row's `along` pins it.
    Brush(item, draw.roughness);
}

void Stage::Label(const Contract::Label& draw)
{
    DrawItem& item = Add("labels");
    item.Rotation = Facing();
    // The browser drivers show the painter's canvas one sRGB step darker than the colours painted
    // on it (#ff955c reaches the screen as #ff4e1b); the words take the colours seen there.
    const auto Seen = [](const std::string& hex) {
        const LinearColor color = HexColor(hex);
        return LinearColor{SrgbToLinear(color.R), SrgbToLinear(color.G), SrgbToLinear(color.B), color.A};
    };
    item.Outlined = !draw.outline.empty();
    if (item.Outlined) item.Outline = Seen(draw.outline);
    // The label painter's measures (engine-core label-painter.ts), in lines: a line of 48 pixels
    // holds letters of 38 with a baseline 12 above its foot, runs 26 apart, an outline 8 wide.
    constexpr double letters = 38.0 / 48, foot = 12.0 / 48, gap = 26.0 / 48;
    constexpr double capMiddle = 0.36 * letters;
    const double size = std::max(0.01f, draw.size);
    const double line = size * UnitsPerMetre;
    item.OutlineWidth = static_cast<float>(4.0 / 38);
    // The canvas, 256 pixels high, faces the camera on a quad whose middle stands half its height
    // above the anchor (engine-core labelQuad); its foot is there, half its height down the
    // camera's up.
    const double half = 128.0 / 48 * line;
    item.Location = ToUePoint(draw.anchor);
    const UeVector canvasFoot = Plus(Plus(item.Location, {0, 0, half}), Times(Up, -half));
    int lines = 0;
    for (const auto& span : draw.spans) lines = std::max(lines, span.line + 1);
    for (int row = 0; row < lines; ++row)
    {
        // Runs of a line are centred on the anchor together.
        double width = 0;
        int runs = 0;
        for (const auto& span : draw.spans)
            if (span.line == row) width += (runs++ ? gap : 0) + TextWidth(span.text) * letters;
        double left = -width / 2;
        // Line 0 is the bottom one; a line's middle is half its capitals above its baseline.
        const double lift = (row + foot + capMiddle) * line;
        for (const auto& span : draw.spans)
        {
            if (span.line != row) continue;
            LabelWords words;
            words.Text = span.text;
            words.Color = Seen(span.color);
            words.Height = letters * line;
            words.Location = Plus(Plus(canvasFoot, Times(Up, lift)), Times(Right, left * line));
            item.Words.push_back(std::move(words));
            left += TextWidth(span.text) * letters + gap;
        }
    }
}

// Session.

Session::Session(const IModelSource& models) : Assets(models) {}

void Session::Receive(const std::string& envelope) { Queue.push_back(envelope); }

std::string Session::Greeting() const
{
    Json::Writer writer;
    writer.BeginObject();
    writer.Key("session");
    writer.Integer(0);
    writer.Key("kind");
    writer.String("hello");
    writer.Key("data");
    writer.String(Contract::Encode(Stage::Hello(Assets, Features)));
    writer.EndObject();
    return writer.Take();
}

std::vector<std::string> Session::TakeReplies()
{
    std::vector<std::string> replies;
    replies.swap(Replies);
    return replies;
}

void Session::Answer(const char* kind, const std::string& data)
{
    Json::Writer writer;
    writer.BeginObject();
    writer.Key("session");
    writer.Integer(Active);
    writer.Key("kind");
    writer.String(kind);
    writer.Key("data");
    writer.String(data);
    writer.EndObject();
    Replies.push_back(writer.Take());
}

void Session::Fail(const std::string& reason)
{
    Failed = reason;
    Answer("failed", reason);
}

void Session::CloseStage()
{
    Open.reset();
    Failed.clear();
}

bool Session::PresentFrame(const std::string& json)
{
    if (!Failed.empty() || !Open || !Open->Loaded()) return false;
    Contract::Frame frame;
    std::string error;
    if (!Contract::Decode(json, frame, error))
    {
        Fail("Frame: " + error);
        return false;
    }
    Open->Present(frame);
    return true;
}

bool Session::Pump()
{
    std::vector<std::string> queued;
    queued.swap(Queue);
    std::string latest;
    bool waiting = false, presented = false;
    for (const std::string& text : queued)
    {
        Json::Value envelope;
        std::string error;
        if (!Json::Parse(text, envelope, error) || !envelope.IsObject())
        {
            Fail("An envelope is not a JSON object: " + error);
            continue;
        }
        std::int32_t session = 0;
        std::string kind, data;
        Json::ReadField(envelope, "session", session);
        Json::ReadField(envelope, "kind", kind);
        Json::ReadField(envelope, "data", data);
        if (session <= 0) continue;
        if (kind == "open")
        {
            waiting = false;
            Active = session;
            CloseStage();
            Answer("hello", Contract::Encode(Stage::Hello(Assets, Features)));
            continue;
        }
        if (session != Active) continue;
        if (kind == "options")
        {
            Contract::Options options;
            if (!Contract::Decode(data, options, error))
            {
                Fail("Options: " + error);
                continue;
            }
            Settings = options;
            HasSettings = true;
            if (Open) Open->SetOptions(options);
        }
        else if (kind == "stage")
        {
            // Frames sent for the last stage do not belong to this one.
            waiting = false;
            CloseStage();
            Open = std::make_unique<Stage>(Assets);
            if (HasSettings) Open->SetOptions(Settings);
            Contract::Stage stage;
            Contract::Report report;
            if (!Contract::Decode(data, stage, error) || !Open->Load(stage, report, error)) Fail("Stage: " + error);
            else Answer("report", Contract::Encode(report));
        }
        else if (kind == "models")
        {
            // Frames before the models were made for nodes that may not exist yet.
            if (waiting) presented = PresentFrame(latest) || presented;
            waiting = false;
            Contract::Models models;
            Contract::Report report;
            if (!Open) Fail("Models arrived before their stage.");
            else if (!Contract::Decode(data, models, error) || !Open->Prepare(models, report, error)) Fail("Models: " + error);
            else Answer("report", Contract::Encode(report));
        }
        else if (kind == "warm")
        {
            // The stage keeps the images the match will name; masks are made when first drawn.
            Contract::Warm warm;
            if (!Contract::Decode(data, warm, error)) Fail("Warm: " + error);
            else
            {
                if (Open) Open->Warm(warm);
                Answer("report", Contract::Encode(Contract::Report()));
            }
        }
        else if (kind == "frame")
        {
            // Only the newest frame of a pump is drawn.
            latest = data;
            waiting = true;
        }
        else if (kind == "close")
        {
            waiting = false;
            Active = 0;
            CloseStage();
        }
    }
    if (waiting) presented = PresentFrame(latest) || presented;
    return presented;
}

void Session::Draw(const IPoseSource& pose)
{
    if (!Failed.empty() || !Open || !Open->Loaded()) return;
    Open->Draw(&pose);
    if (Open->AsksBones()) Answer("poses", Contract::Encode(Open->Poses(pose)));
}

// Lines.

void LineReader::Append(const char* bytes, std::size_t count)
{
    if (From > 0 && From == Pending.size())
    {
        Pending.clear();
        From = 0;
    }
    Pending.append(bytes, count);
}

bool LineReader::Next(std::string& line)
{
    for (;;)
    {
        const std::size_t end = Pending.find('\n', From);
        if (end == std::string::npos)
        {
            Pending.erase(0, From);
            From = 0;
            return false;
        }
        line.assign(Pending, From, end - From);
        From = end + 1;
        if (!line.empty() && line.back() == '\r') line.pop_back();
        if (!line.empty()) return true;
    }
}
} // namespace RaidStage
