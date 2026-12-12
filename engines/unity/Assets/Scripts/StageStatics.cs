using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using W = RunAndRaid.UnityHost.StageContract;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// The stage's grounds and instanced rocks and boxes, lit by the stage's lighting. Each static
    /// hangs under its own root, which a frame can move (`Frame.statics`). The copies of an
    /// instanced group are drawn by the GPU in one call per thousand (Graphics.RenderMeshInstanced)
    /// on every frame Unity renders, however often the host sends frames.
    /// </summary>
    internal sealed class StageStatics : IDisposable
    {
        /// <summary>The most copies one instanced draw takes on every graphics API.</summary>
        private const int Batch = 1023;

        private readonly List<UnityEngine.Object> owned = new();
        private readonly Dictionary<string, Transform> roots = new();
        private readonly List<Transform> moved = new();
        private readonly List<Group> groups = new();

        /// <summary>The instanced copies the stage draws, for checks.</summary>
        public int Instanced { get; }

        private sealed class Group
        {
            public Transform Root;
            public Mesh Mesh;
            public RenderParams Params;
            public Matrix4x4[] Local, World;
            public Bounds Bounds;
        }

        /// <summary>Draws the stage's instanced groups each frame Unity renders.</summary>
        private sealed class InstancedDraw : MonoBehaviour
        {
            public StageStatics Statics;
            private void LateUpdate() => Statics?.Draw();
        }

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
                if (!string.IsNullOrEmpty(ground.textureUrl) && look.Ground)
                {
                    var texture = StageAssets.Image(ground.textureUrl);
                    if (texture)
                    {
                        material.mainTexture = texture;
                        material.mainTextureScale = new Vector2(ground.textureRepeat, ground.textureRepeat * length / ground.size);
                        // Stage images are imported as stored; a ground shows its colours.
                        material.SetFloat("_TexGamma", 1);
                    }
                    else Debug.LogWarning($"Raid Unity stage has no ground texture '{ground.textureUrl}' for {ground.id}.");
                }
                Add(Root(ground.id), ground.id, Own(Ground(ground, length)), material, Vector3.zero, Quaternion.identity, Vector3.one,
                    false, ground.receiveShadows && look.Shadows);
            }
            foreach (var spec in stage.instances ?? Array.Empty<W.Instances>())
            {
                var items = spec.items ?? Array.Empty<W.Instance>();
                if (items.Length == 0) continue;
                var material = Surface(spec.id, Wire.Hex(spec.color));
                material.enableInstancing = true;
                var group = new Group
                {
                    Root = Root(spec.id),
                    Mesh = spec.mesh == "box" ? StageMeshes.Block() : StageMeshes.Rock(),
                    Local = new Matrix4x4[items.Length],
                    World = new Matrix4x4[items.Length],
                };
                group.Params = new RenderParams(material)
                {
                    shadowCastingMode = look.Shadows ? ShadowCastingMode.On : ShadowCastingMode.Off,
                    receiveShadows = look.Shadows,
                    layer = parent.gameObject.layer,
                };
                for (var i = 0; i < items.Length; i++)
                    group.Local[i] = Matrix4x4.TRS(Wire.Point(items[i].position), Wire.Turn(items[i].yaw), Wire.Point(items[i].size));
                group.Bounds = BoundsOf(group.Mesh.bounds, group.Local);
                groups.Add(group);
                Instanced += items.Length;
            }
            if (groups.Count > 0)
            {
                var drawer = new GameObject("instanced statics").AddComponent<InstancedDraw>();
                drawer.transform.SetParent(parent, false);
                drawer.Statics = this;
                owned.Add(drawer.gameObject);
            }
        }

        /// <summary>The box around every copy of a mesh, where the matrices put it.</summary>
        private static Bounds BoundsOf(Bounds mesh, Matrix4x4[] places)
        {
            var bounds = new Bounds(places[0].MultiplyPoint3x4(mesh.center), Vector3.zero);
            foreach (var place in places)
                for (var corner = 0; corner < 8; corner++)
                    bounds.Encapsulate(place.MultiplyPoint3x4(new Vector3(
                        (corner & 1) != 0 ? mesh.max.x : mesh.min.x,
                        (corner & 2) != 0 ? mesh.max.y : mesh.min.y,
                        (corner & 4) != 0 ? mesh.max.z : mesh.min.z)));
            return bounds;
        }

        /// <summary>Queue the instanced copies for the frame Unity renders next.</summary>
        public void Draw()
        {
            foreach (var group in groups)
            {
                if (!group.Root) continue;
                var place = group.Root.localToWorldMatrix;
                for (var i = 0; i < group.Local.Length; i++) group.World[i] = place * group.Local[i];
                var bounds = group.Bounds;
                bounds.center = place.MultiplyPoint3x4(bounds.center);
                var draw = group.Params;
                draw.worldBounds = bounds;
                for (var start = 0; start < group.World.Length; start += Batch)
                    Graphics.RenderMeshInstanced(draw, group.Mesh, 0, group.World, Math.Min(Batch, group.World.Length - start), start);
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
            groups.Clear();
            foreach (var root in roots.Values) if (root) Wire.Release(root.gameObject);
            foreach (var item in owned) Wire.Release(item);
        }
    }
}
