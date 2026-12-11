using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using W = RunAndRaid.UnityHost.StageContract;

namespace RunAndRaid.UnityHost
{
    /// <summary>Conversions from the wire's values to Unity's. The game's axes are Unity's axes.</summary>
    internal static class Wire
    {
        public static Vector3 Point(W.Vec3 value) => new(value.x, value.y, value.z);

        public static W.Vec3 Vec3(Vector3 value) => new() { x = value.x, y = value.y, z = value.z };

        /// <summary>
        /// A point in a bone's contract space (the glTF node's) as a point in the bone's Unity space.
        /// glTFast mirrors every node across X on import.
        /// </summary>
        public static Vector3 BoneSpace(Vector3 point) => new(-point.x, point.y, point.z);

        /// <summary>A turn in a bone's contract space as a turn in the bone's Unity space.</summary>
        public static Quaternion BoneTurn(Quaternion turn) => new(turn.x, -turn.y, -turn.z, turn.w);

        /// <summary>
        /// Turn like a game node: roll about the forward axis, then pitch tipping the top forward,
        /// then yaw from +Z toward +X. Unity's Euler order (Z, X, Y) is that order.
        /// </summary>
        public static Quaternion Turn(float yaw, float pitch = 0, float roll = 0) =>
            Quaternion.Euler(pitch * Mathf.Rad2Deg, yaw * Mathf.Rad2Deg, roll * Mathf.Rad2Deg);

        /// <summary>An sRGB hex colour. Material colours are converted to the working space by Unity.</summary>
        public static Color Hex(string hex, float alpha = 1)
        {
            if (string.IsNullOrEmpty(hex) || !ColorUtility.TryParseHtmlString(hex, out var color)) color = Color.white;
            color.a = alpha;
            return color;
        }

        /// <summary>Vertex colours skip Unity's sRGB conversion, so they are converted here.</summary>
        public static Color VertexColor(Color color) =>
            QualitySettings.activeColorSpace == ColorSpace.Linear ? color.linear : color;

        public static Color Rgb(float[] value, float scale = 1) =>
            value == null || value.Length < 3 ? Color.black : new Color(value[0] * scale, value[1] * scale, value[2] * scale);

        public static Vector3 Direction(float[] value, Vector3 otherwise) =>
            value == null || value.Length < 3 ? otherwise : new Vector3(value[0], value[1], value[2]).normalized;

        /// <summary>Destroy an object in play mode and in the editor's batch checks alike.</summary>
        public static void Release(UnityEngine.Object item)
        {
            if (!item) return;
            if (Application.isPlaying) UnityEngine.Object.Destroy(item);
            else UnityEngine.Object.DestroyImmediate(item);
        }
    }

    /// <summary>
    /// The meshes of the contract's primitives, as packages/engine-driver-babylon-lite/src/geometry.ts
    /// builds them. Every shape fills a box one metre on each side, centred on its origin.
    /// </summary>
    internal static class StageMeshes
    {
        private static readonly Dictionary<string, Mesh> made = new();

        private static Mesh Keep(string key, Func<Mesh> make)
        {
            if (made.TryGetValue(key, out var mesh) && mesh) return mesh;
            mesh = make();
            mesh.name = key;
            mesh.hideFlags = HideFlags.DontSave;
            return made[key] = mesh;
        }

        /// <summary>Triangles with one normal per face. A triangle that faces the origin turns around.</summary>
        private static Mesh Flat(IReadOnlyList<Vector3> corners, IReadOnlyList<int> triangles)
        {
            var count = triangles.Count;
            var positions = new Vector3[count];
            var normals = new Vector3[count];
            for (var at = 0; at < count; at += 3)
            {
                Vector3 a = corners[triangles[at]], b = corners[triangles[at + 1]], c = corners[triangles[at + 2]];
                var normal = Vector3.Cross(b - a, c - a);
                // In Unity, cross(b - a, c - a) points out of a triangle's front face.
                if (Vector3.Dot(normal, a + b + c) < 0)
                {
                    (b, c) = (c, b);
                    normal = -normal;
                }
                normal.Normalize();
                positions[at] = a;
                positions[at + 1] = b;
                positions[at + 2] = c;
                normals[at] = normals[at + 1] = normals[at + 2] = normal;
            }
            var indices = new int[count];
            for (var i = 0; i < count; i++) indices[i] = i;
            return new Mesh { vertices = positions, normals = normals, triangles = indices };
        }

        private static Mesh Smooth(Mesh mesh)
        {
            // Average the face normals of corners that share a place, so curved bodies shade smoothly.
            var positions = mesh.vertices;
            var normals = mesh.normals;
            var sums = new Dictionary<Vector3, Vector3>();
            for (var i = 0; i < positions.Length; i++)
                sums[positions[i]] = (sums.TryGetValue(positions[i], out var sum) ? sum : Vector3.zero) + normals[i];
            for (var i = 0; i < positions.Length; i++) normals[i] = sums[positions[i]].normalized;
            mesh.normals = normals;
            return mesh;
        }

        /// <summary>A body of revolution about +Y through rings of (radius, height).</summary>
        private static Mesh Lathe(IReadOnlyList<Vector2> profile, int sides, bool smooth)
        {
            var corners = new List<Vector3>();
            var triangles = new List<int>();
            foreach (var ring in profile)
                for (var side = 0; side < sides; side++)
                {
                    var angle = side * 2 * Mathf.PI / sides;
                    corners.Add(new Vector3(ring.x * Mathf.Sin(angle), ring.y, ring.x * Mathf.Cos(angle)));
                }
            for (var ring = 0; ring + 1 < profile.Count; ring++)
                for (var side = 0; side < sides; side++)
                {
                    int a = ring * sides + side, b = ring * sides + (side + 1) % sides, c = a + sides, d = b + sides;
                    triangles.AddRange(new[] { a, c, b, b, c, d });
                }
            var mesh = Flat(corners, triangles);
            return smooth ? Smooth(mesh) : mesh;
        }

        private static Vector2[] SphereProfile(int rings, float from)
        {
            var profile = new Vector2[rings + 1];
            for (var ring = 0; ring <= rings; ring++)
            {
                var angle = from + (Mathf.PI - from) * ring / rings;
                profile[rings - ring] = new Vector2(0.5f * Mathf.Sin(angle), 0.5f * Mathf.Cos(angle));
            }
            return profile;
        }

        public static Mesh Shape(string shape) => Keep("shape " + shape, () =>
        {
            switch (shape)
            {
                case "box":
                {
                    var corners = new Vector3[8];
                    for (var corner = 0; corner < 8; corner++)
                        corners[corner] = new Vector3((corner & 1) != 0 ? 0.5f : -0.5f, (corner & 2) != 0 ? 0.5f : -0.5f, (corner & 4) != 0 ? 0.5f : -0.5f);
                    int[][] faces = { new[] { 0, 2, 3, 1 }, new[] { 4, 5, 7, 6 }, new[] { 0, 1, 5, 4 }, new[] { 2, 6, 7, 3 }, new[] { 0, 4, 6, 2 }, new[] { 1, 3, 7, 5 } };
                    var triangles = new List<int>();
                    foreach (var f in faces) triangles.AddRange(new[] { f[0], f[1], f[2], f[0], f[2], f[3] });
                    return Flat(corners, triangles);
                }
                case "octahedron":
                {
                    var corners = new[] { new Vector3(0.5f, 0, 0), new Vector3(-0.5f, 0, 0), new Vector3(0, 0.5f, 0), new Vector3(0, -0.5f, 0), new Vector3(0, 0, 0.5f), new Vector3(0, 0, -0.5f) };
                    return Flat(corners, new[] { 2, 4, 0, 2, 1, 4, 2, 5, 1, 2, 0, 5, 3, 0, 4, 3, 4, 1, 3, 1, 5, 3, 5, 0 });
                }
                case "cylinder":
                    return Lathe(new[] { new Vector2(0, -0.5f), new Vector2(0.5f, -0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, 0.5f) }, 24, false);
                case "cone":
                    return Lathe(new[] { new Vector2(0, -0.5f), new Vector2(0.5f, -0.5f), new Vector2(0, 0.5f) }, 24, false);
                case "dome":
                {
                    // The upper half of a sphere, stretched to fill the box from its floor to its
                    // top, as Babylon's half sphere is.
                    const int rings = 8;
                    var profile = new Vector2[rings + 1];
                    for (var ring = 0; ring <= rings; ring++)
                    {
                        var angle = Mathf.PI / 2 * ring / rings;
                        profile[ring] = new Vector2(0.5f * Mathf.Sin(angle), Mathf.Cos(angle) - 0.5f);
                    }
                    return Lathe(profile, 24, true);
                }
                default:
                    return Lathe(SphereProfile(12, 0), 24, true);
            }
        });

        /// <summary>A sphere of diameter 1 whose U runs once around +Y from +Z toward +X, V foot to crown.</summary>
        public static Mesh Skin() => Keep("skin", () =>
        {
            const int rings = 16, sides = 32;
            var positions = new Vector3[(rings + 1) * (sides + 1)];
            var normals = new Vector3[positions.Length];
            var uv = new Vector2[positions.Length];
            for (var ring = 0; ring <= rings; ring++)
            {
                var v = (float)ring / rings;
                var polar = Mathf.PI * (1 - v);
                for (var side = 0; side <= sides; side++)
                {
                    var u = (float)side / sides;
                    var angle = 2 * Mathf.PI * u;
                    var at = ring * (sides + 1) + side;
                    var normal = new Vector3(Mathf.Sin(polar) * Mathf.Sin(angle), Mathf.Cos(polar), Mathf.Sin(polar) * Mathf.Cos(angle));
                    normals[at] = normal;
                    positions[at] = normal / 2;
                    uv[at] = new Vector2(u, v);
                }
            }
            var indices = new List<int>();
            for (var ring = 0; ring < rings; ring++)
                for (var side = 0; side < sides; side++)
                {
                    var a = ring * (sides + 1) + side;
                    int b = a + 1, c = a + sides + 1, d = c + 1;
                    indices.AddRange(new[] { a, c, b, b, c, d });
                }
            return new Mesh { vertices = positions, normals = normals, uv = uv, triangles = indices.ToArray() };
        });

        /// <summary>A faceted rock: an icosahedron of radius 1, scaled by its half extents.</summary>
        public static Mesh Rock() => Keep("rock", () =>
        {
            var t = (1 + Mathf.Sqrt(5)) / 2;
            var corners = new[]
            {
                new Vector3(-1, t, 0), new Vector3(1, t, 0), new Vector3(-1, -t, 0), new Vector3(1, -t, 0),
                new Vector3(0, -1, t), new Vector3(0, 1, t), new Vector3(0, -1, -t), new Vector3(0, 1, -t),
                new Vector3(t, 0, -1), new Vector3(t, 0, 1), new Vector3(-t, 0, -1), new Vector3(-t, 0, 1),
            };
            for (var i = 0; i < corners.Length; i++) corners[i] = corners[i].normalized;
            int[] faces =
            {
                0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
                3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
            };
            return Flat(corners, faces);
        });

        /// <summary>A box from -1 to 1, scaled by its half extents.</summary>
        public static Mesh Block() => Keep("block", () =>
        {
            var mesh = Flat(Array.ConvertAll(Shape("box").vertices, v => v * 2), (int[])Shape("box").triangles.Clone());
            return mesh;
        });

        /// <summary>A flat square of side 2 on the ground plane, its texture upright from -Z to +Z.</summary>
        public static Mesh GroundSquare() => Keep("ground square", () => new Mesh
        {
            vertices = new[] { new Vector3(-1, 0, -1), new Vector3(1, 0, -1), new Vector3(1, 0, 1), new Vector3(-1, 0, 1) },
            normals = new[] { Vector3.up, Vector3.up, Vector3.up, Vector3.up },
            uv = new[] { new Vector2(0, 0), new Vector2(1, 0), new Vector2(1, 1), new Vector2(0, 1) },
            triangles = new[] { 0, 2, 1, 0, 3, 2 },
        });

        /// <summary>A square of side 1 facing -Z, as a quad turned with the camera faces it.</summary>
        public static Mesh ScreenSquare() => Keep("screen square", () => new Mesh
        {
            vertices = new[] { new Vector3(-0.5f, -0.5f), new Vector3(0.5f, -0.5f), new Vector3(0.5f, 0.5f), new Vector3(-0.5f, 0.5f) },
            normals = new[] { Vector3.back, Vector3.back, Vector3.back, Vector3.back },
            uv = new[] { new Vector2(0, 0), new Vector2(1, 0), new Vector2(1, 1), new Vector2(0, 1) },
            triangles = new[] { 0, 2, 1, 0, 3, 2 },
        });

        /// <summary>A flat disc of radius 1.</summary>
        public static Mesh Disc() => Keep("disc", () =>
        {
            const int segments = 48;
            var positions = new Vector3[segments + 1];
            var triangles = new int[segments * 3];
            for (var i = 0; i < segments; i++)
            {
                var angle = i * 2 * Mathf.PI / segments;
                positions[i + 1] = new Vector3(Mathf.Sin(angle), 0, Mathf.Cos(angle));
                triangles[3 * i] = 0;
                triangles[3 * i + 1] = i + 1;
                triangles[3 * i + 2] = (i + 1) % segments + 1;
            }
            return Upward(new Mesh { vertices = positions, triangles = triangles });
        });

        private static Mesh Upward(Mesh mesh)
        {
            var normals = new Vector3[mesh.vertexCount];
            for (var i = 0; i < normals.Length; i++) normals[i] = Vector3.up;
            mesh.normals = normals;
            return mesh;
        }

        /// <summary>
        /// A flat band between two radii. U runs once around the circle and V from the inner to the
        /// outer edge, so a brush mask strokes it all the way round.
        /// </summary>
        public static void Band(Mesh mesh, float inner, float outer, int segments = 64)
        {
            var positions = new Vector3[2 * (segments + 1)];
            var uv = new Vector2[positions.Length];
            var triangles = new int[6 * segments];
            for (var i = 0; i <= segments; i++)
            {
                var angle = i * 2 * Mathf.PI / segments;
                var direction = new Vector3(Mathf.Sin(angle), 0, Mathf.Cos(angle));
                positions[2 * i] = direction * inner;
                positions[2 * i + 1] = direction * outer;
                uv[2 * i] = new Vector2((float)i / segments, 0);
                uv[2 * i + 1] = new Vector2((float)i / segments, 1);
                if (i == segments) break;
                var t = 6 * i;
                triangles[t] = 2 * i;
                triangles[t + 1] = 2 * i + 1;
                triangles[t + 2] = 2 * i + 2;
                triangles[t + 3] = 2 * i + 2;
                triangles[t + 4] = 2 * i + 1;
                triangles[t + 5] = 2 * i + 3;
            }
            mesh.Clear();
            mesh.vertices = positions;
            mesh.uv = uv;
            mesh.triangles = triangles;
            Upward(mesh);
            mesh.RecalculateBounds();
        }

        /// <summary>A ground wedge of radius 1, `halfAngle` to each side of +Z.</summary>
        public static void Wedge(Mesh mesh, float halfAngle, int segments = 32)
        {
            var positions = new Vector3[segments + 2];
            var triangles = new int[segments * 3];
            for (var i = 0; i <= segments; i++)
            {
                var angle = -halfAngle + 2 * halfAngle * i / segments;
                positions[i + 1] = new Vector3(Mathf.Sin(angle), 0, Mathf.Cos(angle));
                if (i == segments) break;
                triangles[3 * i] = 0;
                triangles[3 * i + 1] = i + 1;
                triangles[3 * i + 2] = i + 2;
            }
            mesh.Clear();
            mesh.vertices = positions;
            mesh.triangles = triangles;
            Upward(mesh);
            mesh.RecalculateBounds();
        }

        /// <summary>A mesh an item rebuilds as its draw changes.</summary>
        public static Mesh Dynamic(string name)
        {
            var mesh = new Mesh { name = name, hideFlags = HideFlags.DontSave, indexFormat = IndexFormat.UInt32 };
            mesh.MarkDynamic();
            return mesh;
        }
    }
}
