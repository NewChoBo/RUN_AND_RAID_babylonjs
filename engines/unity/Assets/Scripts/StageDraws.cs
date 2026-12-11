using System;
using System.Collections.Generic;
using System.Text;
using UnityEngine;
using UnityEngine.Rendering;
using W = RunAndRaid.UnityHost.StageContract;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// Pools for every draw kind of the contract. A frame takes items from the pools in order and
    /// the pools hide what it did not take. Inks are unlit; `lit` shapes take the stage's lighting.
    /// </summary>
    internal sealed class StageDraws : IDisposable
    {
        /// <summary>The width of a line the contract asks to be as thin as the driver draws.</summary>
        private const float Hairline = 0.035f;
        private static readonly int SrcBlend = Shader.PropertyToID("_SrcBlend");
        private static readonly int DstBlend = Shader.PropertyToID("_DstBlend");
        private static readonly int ZWrite = Shader.PropertyToID("_ZWrite");
        private static readonly int Cull = Shader.PropertyToID("_Cull");
        private static readonly int OffsetFactor = Shader.PropertyToID("_OffsetFactor");
        private static readonly int OffsetUnits = Shader.PropertyToID("_OffsetUnits");
        private static readonly int RampTexture = Shader.PropertyToID("_Ramp");
        private static readonly int BrushTexture = Shader.PropertyToID("_Brush");

        private sealed class Item
        {
            public GameObject Object;
            public Transform Transform;
            public MeshFilter Filter;
            public MeshRenderer Renderer;
            public Material Material;
            /// <summary>A mesh of the item's own, rebuilt as its draw changes.</summary>
            public Mesh Mesh;
            /// <summary>What the mesh was last built for.</summary>
            public string Built;
            public bool Shown = true;
            /// <summary>The veil shading the mesh's colours were last set for.</summary>
            public int Version = int.MinValue;
            public StageMasks.Meter Meter;
            public Words Label;
        }

        private sealed class Pool
        {
            private readonly Func<Item> make;
            public readonly List<Item> Items = new();
            private int used;

            public Pool(Func<Item> make) => this.make = make;

            public Item Take()
            {
                if (used == Items.Count) Items.Add(make());
                var item = Items[used++];
                if (!item.Shown)
                {
                    item.Object.SetActive(true);
                    item.Shown = true;
                }
                return item;
            }

            public int Used => used;

            public void Finish()
            {
                for (var index = used; index < Items.Count; index++)
                {
                    var item = Items[index];
                    if (!item.Shown) continue;
                    item.Object.SetActive(false);
                    item.Shown = false;
                }
                used = 0;
            }
        }

        private readonly Transform root;
        private readonly Shader ink, lit, shell, trail;
        private static readonly int ImageMode = Shader.PropertyToID("_Image");
        private readonly Func<int, StageNode> nodeOf;
        private readonly StageImages images;
        private readonly Dictionary<string, Pool> pools = new();
        private readonly Dictionary<string, int> counts = new();
        private readonly List<Item> socketed = new();
        private readonly Font font;
        private float capHeight;
        private Quaternion facing = Quaternion.identity;
        private Vector3 eye;

        /// <summary>Draws made in the last frame, by kind, for checks.</summary>
        public IReadOnlyDictionary<string, int> Counts => counts;

        /// <summary>Whether the sun casts shadows: lit shapes cast and take them, blobs only darken contact.</summary>
        public bool Shadows { get; set; }

        public StageDraws(Transform parent, Func<int, StageNode> nodeOf, bool shadows, StageImages images)
        {
            root = new GameObject("draws").transform;
            root.SetParent(parent, false);
            this.nodeOf = nodeOf;
            this.images = images;
            Shadows = shadows;
            ink = Resources.Load<Shader>("StageInk");
            lit = Resources.Load<Shader>("StageLit");
            shell = Resources.Load<Shader>("StageShell");
            trail = Resources.Load<Shader>("StageTrail");
            font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
        }

        private Pool PoolOf(string key, Func<Item> make)
        {
            if (!pools.TryGetValue(key, out var pool)) pools[key] = pool = new Pool(make);
            return pool;
        }

        private Item Make(string name, Mesh mesh, Material material)
        {
            var item = new GameObject(name);
            item.transform.SetParent(root, false);
            var filter = item.AddComponent<MeshFilter>();
            filter.sharedMesh = mesh;
            var renderer = item.AddComponent<MeshRenderer>();
            renderer.sharedMaterial = material;
            renderer.shadowCastingMode = ShadowCastingMode.Off;
            renderer.receiveShadows = false;
            return new Item { Object = item, Transform = item.transform, Filter = filter, Renderer = renderer, Material = material };
        }

        /// <summary>An item with a mesh of its own, rebuilt by the draw.</summary>
        private Item MakeOwn(string name, Material material)
        {
            var mesh = StageMeshes.Dynamic(name);
            var item = Make(name, mesh, material);
            item.Mesh = mesh;
            return item;
        }

        private Material Ink(Texture texture = null, CullMode cull = CullMode.Off)
        {
            var material = new Material(ink) { hideFlags = HideFlags.DontSave, renderQueue = (int)RenderQueue.Transparent };
            if (texture) material.mainTexture = texture;
            material.SetFloat(Cull, (float)cull);
            return material;
        }

        private static void Paint(Material material, W.Ink ink, float scale = 1)
        {
            material.color = Wire.Hex(ink.color, Mathf.Clamp01(ink.opacity * scale));
            material.SetFloat(SrcBlend, (float)BlendMode.SrcAlpha);
            material.SetFloat(DstBlend, ink.add ? (float)BlendMode.One : (float)BlendMode.OneMinusSrcAlpha);
        }

        private void Count(string kind) => counts[kind] = (counts.TryGetValue(kind, out var count) ? count : 0) + 1;

        /// <summary>
        /// What shapes a disc or a sprite: the image its ink names once loaded, read by its
        /// brightness (1) or as a picture (2), else its light pattern (0), else nothing.
        /// </summary>
        private (Texture2D texture, int mode) Mask(W.Ink ink)
        {
            if (images.TryGet(ink.texture, out var image, out var luminance)) return (image, luminance ? 1 : 2);
            return (string.IsNullOrEmpty(ink.pattern) ? null : StageMasks.Light(ink.pattern, ink.roughness < 0 ? 0 : ink.roughness), 0);
        }

        private Material Shaped(Texture2D texture, int mode)
        {
            var material = Ink(texture);
            material.SetFloat(ImageMode, mode);
            return material;
        }

        /// <summary>Begin a frame seen from `camera`: sprites, bars and labels face it.</summary>
        public void Begin(Camera camera)
        {
            facing = camera.transform.rotation;
            eye = camera.transform.position;
            counts.Clear();
        }

        public void Draw(W.Frame frame)
        {
            foreach (var veil in frame.veils ?? Array.Empty<W.Veil>()) Veil(veil);
            foreach (var ring in frame.rings ?? Array.Empty<W.Ring>()) Ring(ring);
            foreach (var disc in frame.discs ?? Array.Empty<W.Disc>()) Disc(disc);
            foreach (var blob in frame.blobs ?? Array.Empty<W.Blob>()) Blob(blob);
            foreach (var sector in frame.sectors ?? Array.Empty<W.Sector>()) Sector(sector);
            foreach (var line in frame.polylines ?? Array.Empty<W.Polyline>()) Polyline(line);
            foreach (var shape in frame.shapes ?? Array.Empty<W.Shape>()) Shape(shape);
            foreach (var sprite in frame.sprites ?? Array.Empty<W.Sprite>()) Sprite(sprite);
            foreach (var beam in frame.beams ?? Array.Empty<W.Beam>()) Beam(beam);
            foreach (var bar in frame.bars ?? Array.Empty<W.Bar>()) Bar(bar);
            foreach (var strip in frame.trails ?? Array.Empty<W.Trail>()) Trail(strip);
            foreach (var label in frame.labels ?? Array.Empty<W.Label>()) Label(label);
        }

        /// <summary>Hide what this frame did not draw.</summary>
        public void Finish()
        {
            // A shape hung on a bone comes back, so it never leaves with a model that is replaced.
            foreach (var item in socketed) if (item.Transform) item.Transform.SetParent(root, false);
            socketed.Clear();
            foreach (var pool in pools.Values) pool.Finish();
        }

        private void Ring(W.Ring draw)
        {
            var brushed = draw.thickness > 0 && draw.ink.roughness >= 0;
            var level = StageMasks.RoughnessLevel(draw.ink.roughness);
            var key = brushed ? "ring brush " + level : "ring";
            var item = PoolOf(key, () => MakeOwn(key, Ink(brushed ? StageMasks.Brush(level) : null))).Take();
            var width = draw.thickness > 0 ? draw.thickness : Hairline;
            var inner = Mathf.Max(0, draw.radius - width / 2);
            var outer = draw.radius + width / 2;
            var built = inner + "/" + outer;
            if (item.Built != built)
            {
                item.Built = built;
                StageMeshes.Band(item.Mesh, inner, outer);
            }
            item.Transform.SetLocalPositionAndRotation(Wire.Point(draw.center), Quaternion.identity);
            item.Transform.localScale = Vector3.one;
            Paint(item.Material, draw.ink);
            Count("rings");
        }

        private void GroundMark(Vector3 center, float radius, float yaw, W.Ink ink, (Texture2D texture, int mode) shape, string kind, float scale = 1)
        {
            var mask = shape.texture;
            var key = mask ? "mark " + shape.mode + " " + mask.name : "disc";
            var item = PoolOf(key, () => Make(key, mask ? StageMeshes.GroundSquare() : StageMeshes.Disc(), Shaped(mask, shape.mode))).Take();
            item.Transform.SetLocalPositionAndRotation(center, Wire.Turn(yaw));
            item.Transform.localScale = new Vector3(radius, 1, radius);
            Paint(item.Material, ink, scale);
            Count(kind);
        }

        private void Disc(W.Disc draw) => GroundMark(Wire.Point(draw.center), draw.radius, draw.yaw, draw.ink, Mask(draw.ink), "discs");

        private void Blob(W.Blob draw)
        {
            // With sun shadows a blob only darkens close contact, as a halo.
            if (Shadows)
            {
                if (draw.contact <= 0 || draw.ink.opacity <= 0) return;
                GroundMark(Wire.Point(draw.center), draw.radius, 0, draw.ink, (StageMasks.Light("halo", 0), 0), "blobs", draw.contact);
                return;
            }
            var item = PoolOf("blob", () => Make("blob", StageMeshes.GroundSquare(), Ink(StageMasks.Soft()))).Take();
            item.Transform.SetLocalPositionAndRotation(Wire.Point(draw.center), Quaternion.identity);
            item.Transform.localScale = new Vector3(draw.radius, 1, draw.radius);
            Paint(item.Material, draw.ink);
            Count("blobs");
        }

        private void Sector(W.Sector draw)
        {
            var item = PoolOf("sector", () => MakeOwn("sector", Ink())).Take();
            var built = draw.halfAngle.ToString("R");
            if (item.Built != built)
            {
                item.Built = built;
                StageMeshes.Wedge(item.Mesh, draw.halfAngle);
            }
            item.Transform.SetLocalPositionAndRotation(Wire.Point(draw.center), Wire.Turn(draw.yaw));
            item.Transform.localScale = new Vector3(draw.radius, 1, draw.radius);
            Paint(item.Material, draw.ink);
            Count("sectors");
        }

        private void Polyline(W.Polyline draw)
        {
            var points = draw.points ?? Array.Empty<W.Vec3>();
            if (points.Length < 2) return;
            var offsets = draw.offsets ?? Array.Empty<W.Vec3>();
            var hairline = draw.width <= 0 && offsets.Length == 0;
            var count = points.Length + (draw.closed ? 1 : 0);
            Vector3 Point(int index) => Wire.Point(points[index % points.Length]);
            Vector3 Neighbour(int index) => draw.closed
                ? Point((index + points.Length) % points.Length)
                : Point(Mathf.Clamp(index, 0, points.Length - 1));
            var positions = new Vector3[2 * count];
            for (var index = 0; index < count; index++)
            {
                var at = Point(index);
                Vector3 offset;
                if (offsets.Length > 0) offset = Wire.Point(offsets[index % points.Length]);
                else
                {
                    var along = Neighbour(index + 1) - Neighbour(index - 1);
                    if (hairline)
                    {
                        // A hairline turns its width toward the camera, so it shows from any side.
                        var across = Vector3.Cross(along, eye - at);
                        offset = across.sqrMagnitude > 1e-12f ? across.normalized * (Hairline / 2) : Vector3.zero;
                    }
                    else
                    {
                        // A wide line lies flat: each point spreads sideways along the ground.
                        var reach = draw.width / 2 / Mathf.Max(1e-6f, new Vector2(along.x, along.z).magnitude);
                        offset = new Vector3(along.z * reach, 0, -along.x * reach);
                    }
                }
                positions[2 * index] = at + offset;
                positions[2 * index + 1] = at - offset;
            }
            var triangles = new int[6 * (count - 1)];
            for (var segment = 0; segment < count - 1; segment++)
            {
                var at = 2 * segment;
                triangles[6 * segment] = at;
                triangles[6 * segment + 1] = at + 1;
                triangles[6 * segment + 2] = at + 2;
                triangles[6 * segment + 3] = at + 1;
                triangles[6 * segment + 4] = at + 3;
                triangles[6 * segment + 5] = at + 2;
            }
            var item = PoolOf("ribbon", () => MakeOwn("ribbon", Ink())).Take();
            item.Mesh.Clear();
            item.Mesh.vertices = positions;
            item.Mesh.triangles = triangles;
            item.Mesh.RecalculateBounds();
            item.Transform.SetLocalPositionAndRotation(Vector3.zero, Quaternion.identity);
            item.Transform.localScale = Vector3.one;
            Paint(item.Material, draw.ink);
            Count("polylines");
        }

        private void Shape(W.Shape draw)
        {
            Transform bone = null;
            if (!string.IsNullOrEmpty(draw.socketBone))
            {
                // A shape hung on a bone moves with the pose: its place is in the bone's own space.
                bone = nodeOf(draw.socketNode)?.Part(draw.socketBone);
                if (!bone) return;
            }
            var kind = draw.shape ?? "box";
            var surface = string.IsNullOrEmpty(draw.surface) ? "lit" : draw.surface;
            Item item;
            if (surface == "flat")
            {
                item = PoolOf("flat " + kind, () => Make("flat " + kind, StageMeshes.Shape(kind), Ink(null, CullMode.Back))).Take();
                Paint(item.Material, draw.ink);
            }
            else if (surface == "shell")
            {
                item = PoolOf("shell " + kind, () => Make("shell " + kind, StageMeshes.Shape(kind),
                    new Material(shell) { hideFlags = HideFlags.DontSave, renderQueue = (int)RenderQueue.Transparent })).Take();
                Paint(item.Material, draw.ink);
            }
            else if (surface is "facets" or "ripple" or "crackle")
            {
                // A patterned skin wraps a sphere whose U runs around it; every shape wears it as one.
                item = PoolOf("skin " + surface, () => Make("skin " + surface, StageMeshes.Skin(), Ink(StageMasks.Barrier(surface)))).Take();
                Paint(item.Material, draw.ink);
            }
            else
            {
                item = PoolOf("lit " + kind, () => Make("lit " + kind, StageMeshes.Shape(kind),
                    new Material(lit) { hideFlags = HideFlags.DontSave })).Take();
                var opaque = draw.ink.opacity >= 0.999f;
                item.Material.color = Wire.Hex(draw.ink.color, Mathf.Clamp01(draw.ink.opacity));
                item.Material.SetFloat(SrcBlend, (float)(opaque ? BlendMode.One : BlendMode.SrcAlpha));
                item.Material.SetFloat(DstBlend, (float)(opaque ? BlendMode.Zero : BlendMode.OneMinusSrcAlpha));
                item.Material.SetFloat(ZWrite, opaque ? 1 : 0);
                item.Material.renderQueue = (int)(opaque ? RenderQueue.Geometry : RenderQueue.Transparent);
                item.Renderer.shadowCastingMode = opaque && Shadows ? ShadowCastingMode.On : ShadowCastingMode.Off;
                item.Renderer.receiveShadows = Shadows;
            }
            var center = Wire.Point(draw.center);
            var turn = Wire.Turn(draw.yaw, draw.pitch, draw.roll);
            if (bone)
            {
                item.Transform.SetParent(bone, false);
                socketed.Add(item);
                // Parented to the bone, the shape follows it; its offset is in the glTF node's space.
                center = Wire.BoneSpace(center);
                turn = Wire.BoneTurn(turn);
            }
            item.Transform.SetLocalPositionAndRotation(center, turn);
            item.Transform.localScale = Wire.Point(draw.size);
            Count("shapes");
        }

        private void Sprite(W.Sprite draw)
        {
            var (mask, mode) = Mask(draw.ink);
            var key = mask ? "sprite " + mode + " " + mask.name : "sprite";
            var item = PoolOf(key, () => Make(key, StageMeshes.ScreenSquare(), Shaped(mask, mode))).Take();
            item.Transform.SetLocalPositionAndRotation(Wire.Point(draw.center), facing * Quaternion.Euler(0, 0, draw.rotation * Mathf.Rad2Deg));
            item.Transform.localScale = new Vector3(draw.width, draw.height, 1);
            Paint(item.Material, draw.ink);
            Count("sprites");
        }

        private void Beam(W.Beam draw)
        {
            var from = Wire.Point(draw.from);
            var to = Wire.Point(draw.to);
            var length = Vector3.Distance(from, to);
            if (length < 0.001f) return;
            var item = PoolOf("beam", () => Make("beam", StageMeshes.Shape("cylinder"), Ink(null, CullMode.Back))).Take();
            item.Transform.SetLocalPositionAndRotation((from + to) / 2, Quaternion.FromToRotation(Vector3.up, (to - from) / length));
            item.Transform.localScale = new Vector3(draw.width, length, draw.width);
            Paint(item.Material, draw.ink);
            Count("beams");
        }

        private void Bar(W.Bar draw)
        {
            var item = PoolOf("bar", () =>
            {
                var meter = new StageMasks.Meter();
                var made = Make("bar", StageMeshes.ScreenSquare(), Ink(meter.Texture));
                made.Meter = meter;
                return made;
            }).Take();
            item.Meter.Paint(draw);
            item.Transform.SetLocalPositionAndRotation(Wire.Point(draw.anchor), facing);
            item.Transform.localScale = new Vector3(draw.width, draw.thickness, 1);
            item.Material.color = Color.white;
            Count("bars");
        }

        private void Veil(W.Veil draw)
        {
            var item = PoolOf("veil", () =>
            {
                var material = Ink();
                material.color = Color.black;
                material.SetFloat(SrcBlend, (float)BlendMode.SrcAlpha);
                material.SetFloat(DstBlend, (float)BlendMode.OneMinusSrcAlpha);
                // Pulled towards the camera in depth so far ground never shows through it, and drawn
                // before every other see-through draw.
                material.SetFloat(OffsetFactor, -4);
                material.SetFloat(OffsetUnits, -8);
                material.renderQueue = (int)RenderQueue.Transparent - 10;
                return MakeOwn("veil", material);
            }).Take();
            int columns = draw.columns, rows = draw.rows, count = columns * rows;
            var heights = draw.heights ?? Array.Empty<float>();
            var shade = draw.shade ?? Array.Empty<float>();
            double sum = 0;
            foreach (var height in heights) sum += height;
            var built = $"{draw.minX}/{draw.minZ}/{draw.cell}/{columns}/{rows}/{sum:R}";
            if (item.Built != built && count > 0)
            {
                item.Built = built;
                const float lift = 0.1f;
                var positions = new Vector3[count];
                for (var id = 0; id < count; id++)
                    positions[id] = new Vector3(draw.minX + (id % columns + 0.5f) * draw.cell,
                        (id < heights.Length ? heights[id] : 0) + lift, draw.minZ + (id / columns + 0.5f) * draw.cell);
                var indices = new List<int>();
                for (var r = 0; r + 1 < rows; r++)
                    for (var c = 0; c + 1 < columns; c++)
                    {
                        var a = r * columns + c;
                        indices.AddRange(new[] { a, a + columns, a + 1, a + 1, a + columns, a + columns + 1 });
                    }
                item.Mesh.Clear();
                item.Mesh.vertices = positions;
                item.Mesh.colors = new Color[count];
                item.Mesh.triangles = indices.ToArray();
                item.Mesh.RecalculateBounds();
                item.Version = int.MinValue;
            }
            if (item.Version != draw.version && count > 0)
            {
                item.Version = draw.version;
                var colors = new Color[count];
                for (var id = 0; id < count; id++) colors[id] = new Color(1, 1, 1, id < shade.Length ? shade[id] : 0);
                item.Mesh.colors = colors;
            }
            item.Material.color = Wire.Hex(draw.color);
            item.Transform.SetLocalPositionAndRotation(Vector3.zero, Quaternion.identity);
            Count("veils");
        }

        private void Trail(W.Trail draw)
        {
            var rows = draw.rows ?? Array.Empty<W.TrailRow>();
            var head = string.IsNullOrEmpty(draw.headBone) ? null : nodeOf(draw.headNode)?.Part(draw.headBone);
            var count = rows.Length + (head ? 1 : 0);
            if (count < 2) return;
            var ramp = !string.IsNullOrEmpty(draw.rampKey) && draw.ramp != null && draw.ramp.Length >= 4;
            var item = PoolOf("trail", () => MakeOwn("trail", new Material(trail) { hideFlags = HideFlags.DontSave, renderQueue = (int)RenderQueue.Transparent })).Take();
            var positions = new Vector3[2 * count];
            var colors = new Color[2 * count];
            var across = new Vector2[2 * count];
            var stroke = new Vector2[2 * count];
            var inner = Wire.VertexColor(Wire.Hex(draw.innerColor));
            var outer = Wire.VertexColor(Wire.Hex(draw.outerColor));
            var row = 0;
            void Lay(Vector3 from, Vector3 to, float alpha, float along)
            {
                positions[2 * row] = from;
                positions[2 * row + 1] = to;
                colors[2 * row] = new Color(inner.r, inner.g, inner.b, draw.innerOpacity * alpha);
                colors[2 * row + 1] = new Color(outer.r, outer.g, outer.b, draw.outerOpacity * alpha);
                across[2 * row] = new Vector2(0, 0.5f);
                across[2 * row + 1] = new Vector2(1, 0.5f);
                stroke[2 * row] = new Vector2(along, 0);
                stroke[2 * row + 1] = new Vector2(along, 1);
                row++;
            }
            // The live edge of the posed bone, so the strip touches what leaves it.
            if (head)
                Lay(head.TransformPoint(Wire.BoneSpace(Wire.Point(draw.headInner))),
                    head.TransformPoint(Wire.BoneSpace(Wire.Point(draw.headOuter))), draw.headAlpha, draw.headAlong);
            foreach (var cross in rows) Lay(Wire.Point(cross.inner), Wire.Point(cross.outer), cross.alpha, cross.along);
            var triangles = new int[6 * (count - 1)];
            for (var segment = 0; segment < count - 1; segment++)
            {
                var at = 2 * segment;
                triangles[6 * segment] = at;
                triangles[6 * segment + 1] = at + 1;
                triangles[6 * segment + 2] = at + 2;
                triangles[6 * segment + 3] = at + 2;
                triangles[6 * segment + 4] = at + 1;
                triangles[6 * segment + 5] = at + 3;
            }
            item.Mesh.Clear();
            item.Mesh.vertices = positions;
            item.Mesh.colors = colors;
            item.Mesh.uv = across;
            item.Mesh.uv2 = stroke;
            item.Mesh.triangles = triangles;
            item.Mesh.RecalculateBounds();
            item.Transform.SetLocalPositionAndRotation(Vector3.zero, Quaternion.identity);
            item.Material.SetTexture(BrushTexture, StageMasks.Brush(draw.roughness));
            item.Material.SetTexture(RampTexture, ramp ? StageMasks.Ramp(draw.rampKey, draw.rampWidth, draw.ramp) : Texture2D.whiteTexture);
            item.Material.SetFloat(SrcBlend, (float)BlendMode.SrcAlpha);
            item.Material.SetFloat(DstBlend, (float)(ramp ? BlendMode.One : BlendMode.OneMinusSrcAlpha));
            Count("trails");
        }

        /// <summary>The lines of a label, each a bold text mesh in front of its outline.</summary>
        private sealed class Words
        {
            public readonly List<TextMesh> Lines = new();
            public readonly List<TextMesh[]> Outlines = new();
            public string Shown;
        }

        /// <summary>Outline copies sit this far around a line, as a share of its height.</summary>
        private static readonly Vector2[] OutlineSteps =
        {
            new(1, 0), new(-1, 0), new(0, 1), new(0, -1), new(0.7f, 0.7f), new(-0.7f, 0.7f), new(0.7f, -0.7f), new(-0.7f, -0.7f),
        };

        private TextMesh Text(Transform parent, string name, int order)
        {
            var made = new GameObject(name);
            made.transform.SetParent(parent, false);
            var text = made.AddComponent<TextMesh>();
            text.font = font;
            text.fontSize = 64;
            text.fontStyle = FontStyle.Bold;
            text.anchor = TextAnchor.LowerCenter;
            text.alignment = TextAlignment.Center;
            text.richText = true;
            var renderer = made.GetComponent<MeshRenderer>();
            renderer.sharedMaterial = font ? font.material : null;
            renderer.shadowCastingMode = ShadowCastingMode.Off;
            renderer.receiveShadows = false;
            renderer.sortingOrder = order;
            return text;
        }

        /// <summary>The height of a capital letter of a text mesh of size 1.</summary>
        private float CapHeight()
        {
            if (capHeight > 0) return capHeight;
            var probe = Text(root, "measure", 0);
            probe.text = "H";
            probe.characterSize = 1;
            var height = probe.GetComponent<MeshRenderer>().bounds.size.y;
            Wire.Release(probe.gameObject);
            // A text mesh of font size 64 shows a capital about 4.5 units tall where none was measured.
            return capHeight = height > 0.01f ? height : 4.5f;
        }

        private void Label(W.Label draw)
        {
            var item = PoolOf("label", () =>
            {
                var made = new GameObject("label");
                made.transform.SetParent(root, false);
                return new Item { Object = made, Transform = made.transform, Label = new Words() };
            }).Take();
            var label = item.Label;
            var spans = draw.spans ?? Array.Empty<W.LabelSpan>();
            var lineCount = 0;
            foreach (var span in spans) lineCount = Math.Max(lineCount, span.line + 1);
            var key = draw.outline + "|" + JsonUtility.ToJson(draw);
            var size = Mathf.Max(0.01f, draw.size);
            // Letters are about four fifths of a line; a capital is about seven tenths of them.
            var characterSize = 0.8f * 0.7f * size / CapHeight();
            while (label.Lines.Count < lineCount)
            {
                var row = label.Lines.Count;
                var outlines = new TextMesh[OutlineSteps.Length];
                for (var i = 0; i < outlines.Length; i++) outlines[i] = Text(item.Transform, "outline " + row, 0);
                label.Outlines.Add(outlines);
                label.Lines.Add(Text(item.Transform, "line " + row, 1));
            }
            if (label.Shown != key)
            {
                label.Shown = key;
                for (var row = 0; row < label.Lines.Count; row++)
                {
                    var rich = new StringBuilder();
                    var plain = new StringBuilder();
                    foreach (var span in spans)
                    {
                        if (span.line != row) continue;
                        if (plain.Length > 0)
                        {
                            rich.Append("  ");
                            plain.Append("  ");
                        }
                        rich.Append("<color=").Append(span.color).Append('>').Append(span.text).Append("</color>");
                        plain.Append(span.text);
                    }
                    var shown = row < lineCount;
                    label.Lines[row].gameObject.SetActive(shown);
                    label.Lines[row].text = rich.ToString();
                    var outlined = shown && !string.IsNullOrEmpty(draw.outline);
                    foreach (var outline in label.Outlines[row])
                    {
                        outline.gameObject.SetActive(outlined);
                        outline.text = plain.ToString();
                        outline.color = Wire.Hex(draw.outline);
                    }
                }
            }
            for (var row = 0; row < label.Lines.Count; row++)
            {
                // Line 0 is the bottom one. Its baseline stands a quarter of a line above the anchor;
                // a text mesh anchored low puts its descent, about a sixth of a line, below that.
                var lift = new Vector3(0, (row + 0.1f) * size, 0);
                label.Lines[row].characterSize = characterSize;
                label.Lines[row].transform.localPosition = lift;
                for (var i = 0; i < OutlineSteps.Length; i++)
                {
                    var outline = label.Outlines[row][i];
                    outline.characterSize = characterSize;
                    outline.transform.localPosition = lift + (Vector3)(OutlineSteps[i] * 0.06f * size) + new Vector3(0, 0, 0.002f);
                }
            }
            item.Transform.SetLocalPositionAndRotation(Wire.Point(draw.anchor), facing);
            item.Transform.localScale = Vector3.one;
            Count("labels");
        }

        public void Dispose()
        {
            var materials = new HashSet<Material>();
            foreach (var pool in pools.Values)
                foreach (var item in pool.Items)
                {
                    if (item.Material) materials.Add(item.Material);
                    Wire.Release(item.Mesh);
                    item.Meter?.Dispose();
                }
            foreach (var material in materials) Wire.Release(material);
            if (root) Wire.Release(root.gameObject);
        }
    }
}
