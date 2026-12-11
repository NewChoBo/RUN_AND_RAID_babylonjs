using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using W = RunAndRaid.UnityHost.StageContract;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// The stage's grounds and instanced rocks and boxes, lit by the stage's lighting. Each static
    /// hangs under its own root, which a frame can move (`Frame.statics`).
    /// </summary>
    internal sealed class StageStatics : IDisposable
    {
        private readonly List<UnityEngine.Object> owned = new();
        private readonly Dictionary<string, Transform> roots = new();
        private readonly List<Transform> moved = new();

        public StageStatics(W.Stage stage, Transform parent, Shader lit, StageLook look)
        {
            Material Surface(string name, Color color, float tint = 0)
            {
                var material = Own(new Material(lit) { name = name, color = color });
                material.SetFloat("_Terrain", tint);
                return material;
            }
            Transform Root(string id)
            {
                var root = new GameObject(id + " place").transform;
                root.SetParent(parent, false);
                roots[id] = root;
                return root;
            }

            foreach (var ground in stage.grounds ?? Array.Empty<W.Ground>())
            {
                var colored = ground.vertexColors != null && ground.vertexColors.Length > 0;
                var material = Surface(ground.id, string.IsNullOrEmpty(ground.color) ? Color.white : Wire.Hex(ground.color), colored ? 1 : 0);
                var length = ground.length > 0 ? ground.length : ground.size;
                if (!string.IsNullOrEmpty(ground.textureAsset) && look.Ground)
                {
                    var texture = Resources.Load<Texture2D>("StageTextures/" + ground.textureAsset);
                    if (texture)
                    {
                        material.mainTexture = texture;
                        material.mainTextureScale = new Vector2(ground.textureRepeat, ground.textureRepeat * length / ground.size);
                    }
                }
                Add(Root(ground.id), ground.id, Own(Ground(ground, length)), material, Vector3.zero, Quaternion.identity, Vector3.one,
                    false, ground.receiveShadows && look.Shadows);
            }
            foreach (var group in stage.instances ?? Array.Empty<W.Instances>())
            {
                var root = Root(group.id);
                var mesh = group.mesh == "box" ? StageMeshes.Block() : StageMeshes.Rock();
                var material = Surface(group.id, Wire.Hex(group.color));
                foreach (var item in group.items ?? Array.Empty<W.Instance>())
                    Add(root, group.id, mesh, material, Wire.Point(item.position), Wire.Turn(item.yaw), Wire.Point(item.size), look.Shadows, look.Shadows);
            }
        }

        /// <summary>Rows from -Z to +Z and columns from -X to +X, as the contract lists vertices.</summary>
        private static Mesh Ground(W.Ground ground, float length)
        {
            int tiles = Math.Max(1, ground.subdivisions), side = tiles + 1;
            var vertices = new Vector3[side * side];
            var uv = new Vector2[vertices.Length];
            var colors = new Color[vertices.Length];
            var indices = new int[tiles * tiles * 6];
            var heights = ground.heights ?? Array.Empty<float>();
            var tints = ground.vertexColors ?? Array.Empty<float>();
            for (var z = 0; z < side; z++)
            for (var x = 0; x < side; x++)
            {
                int index = z * side + x;
                float u = (float)x / tiles, v = (float)z / tiles;
                var height = index < heights.Length ? heights[index] : 0;
                vertices[index] = new Vector3(ground.centerX + (u - 0.5f) * ground.size, ground.y + height, ground.centerZ + (v - 0.5f) * length);
                uv[index] = new Vector2(u, v);
                colors[index] = 3 * index + 2 < tints.Length
                    ? Wire.VertexColor(new Color(tints[3 * index], tints[3 * index + 1], tints[3 * index + 2]))
                    : Color.white;
                if (x == tiles || z == tiles) continue;
                int triangle = (z * tiles + x) * 6;
                indices[triangle] = index;
                indices[triangle + 1] = index + side;
                indices[triangle + 2] = index + 1;
                indices[triangle + 3] = index + 1;
                indices[triangle + 4] = index + side;
                indices[triangle + 5] = index + side + 1;
            }
            var mesh = new Mesh
            {
                name = ground.id,
                indexFormat = IndexFormat.UInt32,
                vertices = vertices,
                uv = uv,
                colors = colors,
                triangles = indices,
            };
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            return mesh;
        }

        private static void Add(Transform root, string name, Mesh mesh, Material material, Vector3 position, Quaternion rotation, Vector3 scale, bool cast, bool receive)
        {
            var item = new GameObject(name);
            item.transform.SetParent(root, false);
            item.transform.SetLocalPositionAndRotation(position, rotation);
            item.transform.localScale = scale;
            item.AddComponent<MeshFilter>().sharedMesh = mesh;
            var renderer = item.AddComponent<MeshRenderer>();
            renderer.sharedMaterial = material;
            renderer.receiveShadows = receive;
            renderer.shadowCastingMode = cast ? ShadowCastingMode.On : ShadowCastingMode.Off;
        }

        /// <summary>Move the statics a frame names. One it leaves out is back where the stage put it.</summary>
        public void Place(W.StaticPlace[] places)
        {
            foreach (var root in moved) root.localPosition = Vector3.zero;
            moved.Clear();
            foreach (var place in places ?? Array.Empty<W.StaticPlace>())
            {
                if (!roots.TryGetValue(place.id, out var root)) continue;
                root.localPosition = Wire.Point(place.offset);
                moved.Add(root);
            }
        }

        private T Own<T>(T item) where T : UnityEngine.Object
        {
            owned.Add(item);
            return item;
        }

        public void Dispose()
        {
            foreach (var root in roots.Values) if (root) Wire.Release(root.gameObject);
            foreach (var item in owned) Wire.Release(item);
        }
    }
}
