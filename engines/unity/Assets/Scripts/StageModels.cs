using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using UnityEngine;
using UnityEngine.Rendering;
using W = RunAndRaid.UnityHost.StageContract;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// One `ModelSpec` of the stage: the model baked from its `url` (StageAssets), or a grey
    /// stand-in when the build does not carry the file. It measures
    /// the model and the weapon edges the spec asks for once, applies its finish, and keeps copies
    /// for the nodes that show it.
    /// </summary>
    internal sealed class StageModel : IDisposable
    {
        /// <summary>The base colour of glTF materials and of Unity's own, in the order they are tried.</summary>
        internal static readonly string[] ColorProperties = { "baseColorFactor", "_BaseColor", "_Color" };
        /// <summary>The base colour image of glTF materials and of Unity's own.</summary>
        internal static readonly string[] TextureProperties = { "baseColorTexture", "_BaseMap", "_MainTex" };
        /// <summary>What the parts a spec hangs on a copy's bones are named from: they are not measured.</summary>
        private const string PartPrefix = "spec part ";
        private static readonly int Highlight = Shader.PropertyToID("_Highlight");
        private static readonly int Gloss = Shader.PropertyToID("_Gloss");
        private static readonly int Glow = Shader.PropertyToID("_Glow");

        public string Id => spec.id;
        /// <summary>The spec as JSON: a model asked for again with the same spec is kept.</summary>
        public string Key { get; }
        public W.ModelReport Report { get; }
        /// <summary>Whether the project had no asset for the model and shows a stand-in.</summary>
        public bool StandIn => !prefab;
        /// <summary>The parts the spec's aims bound on a copy, for checks.</summary>
        public int Aims => made.Count > 0 ? made[0].Aims : 0;

        private readonly W.Model spec;
        private readonly GameObject prefab;
        private readonly Transform parent;
        private readonly StageLook look;
        private readonly Material standIn;
        internal readonly Shader Body;
        /// <summary>The finish the spec asks for, when the stage applies it.</summary>
        internal readonly StageFinish Finish;
        /// <summary>Clip names a pose layer can use, mapped to the source take.</summary>
        internal readonly Dictionary<string, string> TakeOf = new();
        internal readonly Dictionary<string, float> Seconds = new();
        /// <summary>"" for the rest of the body, then each mask by name.</summary>
        internal readonly string[] Regions;
        /// <summary>The region of each part by its matching name. Parts no mask claims are the rest.</summary>
        internal readonly Dictionary<string, string> RegionOf = new();
        private readonly float lift;
        /// <summary>The surfaces `paints` name, each with the material that paints them.</summary>
        private readonly (Regex mesh, Material material)[] paints;
        /// <summary>The material of each of the spec's `parts`, shared by every copy.</summary>
        private readonly Material[] partMaterials;
        private readonly List<StageNode> free = new();
        private readonly List<StageNode> made = new();

        public StageModel(W.Model spec, Transform parent, StageLook look, Shader lit, Shader body, StageFinish finish)
        {
            this.spec = spec;
            this.parent = parent;
            this.look = look;
            Body = body;
            Finish = finish;
            Key = JsonUtility.ToJson(spec);
            prefab = StageAssets.Model(spec.url);
            if (!prefab) standIn = new Material(lit) { color = new Color(0.6f, 0.64f, 0.68f), hideFlags = HideFlags.DontSave };
            paints = Array.ConvertAll(spec.paints ?? Array.Empty<W.ModelPaint>(),
                paint => (new Regex(paint.mesh), Surface(lit, paint.color, paint.glow)));
            partMaterials = Array.ConvertAll(spec.parts ?? Array.Empty<W.ModelPart>(),
                part => Surface(lit, part.color, part.glow));
            var masks = look.Blend ? spec.masks ?? Array.Empty<W.BoneMask>() : Array.Empty<W.BoneMask>();
            Regions = new string[masks.Length + 1];
            Regions[0] = "";
            for (var i = 0; i < masks.Length; i++) Regions[i + 1] = masks[i].name;

            var first = new StageNode(this, Instantiate(), look);
            made.Add(first);
            var box = Measure(first);
            lift = spec.keepOrigin ? 0 : -box.min.y;
            first.Lift(lift);
            // Edges are measured and parts bound in the pose the model loaded in.
            var edges = Edges(first.Root, spec.edges ?? Array.Empty<W.EdgeRequest>());
            first.BindAims(spec.aims);
            first.Show(false);
            free.Add(first);

            if (first.Animation)
            {
                foreach (AnimationState state in first.Animation)
                {
                    if (!spec.everyTake && Array.IndexOf(spec.takes ?? Array.Empty<string>(), state.name) < 0) continue;
                    TakeOf[state.name] = state.name;
                    Seconds[state.name] = state.length;
                }
                foreach (var alias in spec.aliases ?? Array.Empty<W.Alias>())
                    if (TakeOf.ContainsKey(alias.take) && !TakeOf.ContainsKey(alias.name))
                        TakeOf[alias.name] = alias.take;
                ClaimRegions(first.Root.transform, masks);
            }
            var clips = new List<W.Clip>();
            foreach (var (name, take) in TakeOf) clips.Add(new W.Clip { name = name, seconds = Seconds[take] });
            Report = new W.ModelReport
            {
                id = spec.id,
                clips = clips.ToArray(),
                box = new W.Box
                {
                    foot = 0,
                    head = box.size.y,
                    halfWidth = box.extents.x,
                    halfDepth = box.extents.z,
                },
                edges = edges,
            };
            // Copies for every node that can show the model at once, made before the match.
            for (var i = 1; i < Math.Max(1, spec.instances); i++) free.Add(Make());
        }

        /// <summary>The name a mask's pattern and a socket's bone are matched against.</summary>
        internal static string PartName(string name) => name.Replace('_', ' ');

        private void ClaimRegions(Transform root, W.BoneMask[] masks)
        {
            var parts = root.GetComponentsInChildren<Transform>(true);
            foreach (var mask in masks)
            {
                var pattern = new Regex(mask.pattern);
                var start = string.IsNullOrEmpty(mask.ancestorsOf) ? null : new Regex(mask.ancestorsOf);
                var during = start == null ? null : new Regex(mask.ancestorsWhile ?? "");
                foreach (var part in parts)
                {
                    var name = PartName(part.name);
                    if (pattern.IsMatch(name)) RegionOf.TryAdd(name, mask.name);
                    if (start == null || !start.IsMatch(name)) continue;
                    for (var up = part.parent; up && during.IsMatch(PartName(up.name)); up = up.parent)
                        RegionOf.TryAdd(PartName(up.name), mask.name);
                }
            }
        }

        /// <summary>
        /// The edges of the rigid parts the spec asks for, in each part's bone space: a part is the
        /// vertices of a skinned body bound to its bone alone, taken to the bone's space by its bind
        /// pose. The tip is the vertex farthest along the axis and the inner point the vertex nearest
        /// `innerFraction` of the way there. Unity has no query for this, so the mesh is read.
        /// </summary>
        private static W.BoneEdge[] Edges(GameObject root, W.EdgeRequest[] requests)
        {
            var edges = new List<W.BoneEdge>();
            if (requests.Length == 0) return edges.ToArray();
            var bodies = root.GetComponentsInChildren<SkinnedMeshRenderer>(true);
            foreach (var request in requests)
            {
                foreach (var body in bodies)
                {
                    var mesh = body.sharedMesh;
                    if (!mesh || !mesh.isReadable) continue;
                    var joint = Array.FindIndex(body.bones, bone => bone && PartName(bone.name) == PartName(request.bone));
                    if (joint < 0) continue;
                    var weights = mesh.boneWeights;
                    var positions = mesh.vertices;
                    var bind = mesh.bindposes[joint];
                    var vertices = new List<Vector3>();
                    for (var i = 0; i < positions.Length && i < weights.Length; i++)
                    {
                        if (weights[i].boneIndex0 != joint || weights[i].weight0 < 0.99f) continue;
                        vertices.Add(Wire.BoneSpace(bind.MultiplyPoint3x4(positions[i])));
                    }
                    if (vertices.Count == 0) continue;
                    var along = request.axis == "x" ? 0 : 2;
                    var tip = vertices[0];
                    foreach (var point in vertices) if (point[along] > tip[along]) tip = point;
                    if (tip[along] <= 0) continue;
                    var target = tip * request.innerFraction;
                    var inner = vertices[0];
                    foreach (var point in vertices)
                        if ((target - point).sqrMagnitude < (target - inner).sqrMagnitude) inner = point;
                    edges.Add(new W.BoneEdge { bone = request.bone, inner = Wire.Vec3(inner), tip = Wire.Vec3(tip) });
                    break;
                }
            }
            return edges.ToArray();
        }

        private GameObject Instantiate()
        {
            var root = new GameObject(spec.id);
            root.transform.SetParent(parent, false);
            var rig = new GameObject("rig").transform;
            rig.SetParent(root.transform, false);
            rig.localScale = Vector3.one * spec.scale;
            if (prefab)
            {
                var copy = UnityEngine.Object.Instantiate(prefab, rig, false);
                if (Finish != null)
                    foreach (var renderer in root.GetComponentsInChildren<Renderer>(true)) Finish.Dress(renderer);
                Dress(copy.transform);
                return root;
            }
            var body = new GameObject("stand-in");
            body.transform.SetParent(rig, false);
            body.transform.localPosition = new Vector3(0, 0.9f, 0) / Math.Max(spec.scale, 1e-4f);
            body.transform.localScale = new Vector3(0.8f, 1.8f, 0.8f) / Math.Max(spec.scale, 1e-4f);
            body.AddComponent<MeshFilter>().sharedMesh = StageMeshes.Shape("cylinder");
            body.AddComponent<MeshRenderer>().sharedMaterial = standIn;
            return root;
        }

        /// <summary>A plain lit surface of a paint or a part, as Babylon's StandardMaterial shows one.</summary>
        private static Material Surface(Shader lit, string color, float glow)
        {
            var material = new Material(lit) { color = Wire.Hex(color), hideFlags = HideFlags.DontSave };
            material.SetFloat(Glow, glow);
            Matte(material);
            return material;
        }

        private static void Matte(Material material)
        {
            material.SetColor(Highlight, material.color * 0.22f);
            material.SetFloat(Gloss, 64);
        }

        /// <summary>
        /// Paint the surfaces the spec's `paints` name, the last paint whose pattern matches a
        /// renderer's name winning, and hang its `parts` on the copy's bones. A part's place is in its
        /// bone's glTF space, as a frame's shapes hung on a bone are (StageDraws).
        /// </summary>
        private void Dress(Transform copy)
        {
            if (paints.Length > 0)
                foreach (var renderer in copy.GetComponentsInChildren<Renderer>(true))
                    foreach (var (mesh, material) in paints)
                    {
                        if (!mesh.IsMatch(renderer.name)) continue;
                        var materials = renderer.sharedMaterials;
                        for (var i = 0; i < materials.Length; i++) materials[i] = material;
                        renderer.sharedMaterials = materials;
                    }
            if (partMaterials.Length == 0) return;
            var bones = new Dictionary<string, Transform>();
            foreach (var bone in copy.GetComponentsInChildren<Transform>(true)) bones.TryAdd(PartName(bone.name), bone);
            for (var i = 0; i < partMaterials.Length; i++)
            {
                var part = spec.parts[i];
                if (!bones.TryGetValue(PartName(part.bone ?? ""), out var bone)) continue;
                var shape = new GameObject(PartPrefix + i);
                shape.transform.SetParent(bone, false);
                shape.transform.SetLocalPositionAndRotation(
                    Wire.BoneSpace(Wire.Point(part.center)), Wire.BoneTurn(Wire.Turn(part.yaw, part.pitch, part.roll)));
                shape.transform.localScale = Wire.Point(part.size);
                shape.AddComponent<MeshFilter>().sharedMesh = StageMeshes.Shape(string.IsNullOrEmpty(part.shape) ? "box" : part.shape);
                shape.AddComponent<MeshRenderer>().sharedMaterial = partMaterials[i];
            }
        }

        /// <summary>
        /// Follow the graphics options: the finish's strength, and the shine of metal parts, which
        /// the metals setting polishes. The light probe a reflective metal mirrors in Babylon is not
        /// drawn here; it shines as polished metal does, a little brighter.
        /// </summary>
        public void Follow(W.Options options)
        {
            Finish?.Follow(options);
            var share = options?.metals switch
            {
                "polished" => 0.62f,
                "reflective" => 0.84f,
                _ => 0f,
            };
            for (var i = 0; i < partMaterials.Length; i++)
            {
                var part = spec.parts[i];
                if (share == 0 || string.IsNullOrEmpty(part.specular))
                {
                    Matte(partMaterials[i]);
                    continue;
                }
                partMaterials[i].SetColor(Highlight, Wire.Hex(part.specular) * share);
                partMaterials[i].SetFloat(Gloss, part.power);
            }
        }

        /// <summary>
        /// The rest box of a copy at the origin, before any clip moves it. A skinned mesh is measured
        /// where its bones put it: glTF ignores the transform of a skinned mesh's own node.
        /// </summary>
        private static Bounds Measure(StageNode node)
        {
            var bounds = new Bounds();
            var any = false;
            void Add(Vector3 point)
            {
                if (any) bounds.Encapsulate(point);
                else bounds = new Bounds(point, Vector3.zero);
                any = true;
            }
            foreach (var renderer in node.Root.GetComponentsInChildren<Renderer>(true))
            {
                if (renderer.name.StartsWith(PartPrefix, StringComparison.Ordinal)) continue;
                if (renderer is SkinnedMeshRenderer skinned)
                {
                    if (!skinned.sharedMesh) continue;
                    var baked = new Mesh();
                    // The baked skin is in the renderer's own space, the model's scale included there.
                    skinned.BakeMesh(baked, true);
                    var place = skinned.transform.localToWorldMatrix;
                    foreach (var vertex in baked.vertices) Add(place.MultiplyPoint3x4(vertex));
                    Wire.Release(baked);
                    continue;
                }
                if (!renderer.TryGetComponent<MeshFilter>(out var filter) || !filter.sharedMesh) continue;
                var local = filter.sharedMesh.bounds;
                var matrix = renderer.transform.localToWorldMatrix;
                for (var corner = 0; corner < 8; corner++)
                    Add(matrix.MultiplyPoint3x4(new Vector3(
                        (corner & 1) != 0 ? local.max.x : local.min.x,
                        (corner & 2) != 0 ? local.max.y : local.min.y,
                        (corner & 4) != 0 ? local.max.z : local.min.z)));
            }
            return any ? bounds : new Bounds(new Vector3(0, 0.5f, 0), new Vector3(0.8f, 1, 0.8f));
        }

        private StageNode Make()
        {
            var node = new StageNode(this, Instantiate(), look);
            node.Lift(lift);
            node.BindAims(spec.aims);
            node.Show(false);
            made.Add(node);
            return node;
        }

        /// <summary>A copy for a node: one put back, one made ahead, or a new one.</summary>
        public StageNode Take()
        {
            if (free.Count == 0) return Make();
            var node = free[free.Count - 1];
            free.RemoveAt(free.Count - 1);
            return node;
        }

        /// <summary>Hide a copy and keep it for the next node that shows the model.</summary>
        public void Give(StageNode node)
        {
            node.Show(false);
            free.Add(node);
        }

        /// <summary>
        /// Whether fog leaves the model clear (`ModelSpec.fog` false). Built-in shaders take the
        /// scene's fog on every material, so such a model is drawn with StageBody, which can skip it.
        /// </summary>
        internal bool Clear => !spec.fog;

        /// <summary>Which shadows the model takes part in.</summary>
        internal (bool cast, bool receive) Shadows => !look.Shadows ? (false, false) : spec.shadows switch
        {
            "cast" => (true, false),
            "receive" => (false, true),
            "none" => (false, false),
            _ => (true, true),
        };

        public void Dispose()
        {
            foreach (var node in made)
            {
                node.Dispose();
                Wire.Release(node.Root);
            }
            made.Clear();
            free.Clear();
            Finish?.Dispose();
            Wire.Release(standIn);
            foreach (var (_, material) in paints) Wire.Release(material);
            foreach (var material in partMaterials) Wire.Release(material);
        }
    }

    /// <summary>
    /// One copy of a model in the scene. Pose layers are applied with legacy Animation states, one
    /// for each clip, bone region and use in the frame, as the Babylon Lite driver mixes its groups.
    /// </summary>
    internal sealed class StageNode
    {
        private static readonly int BodyColor = Shader.PropertyToID("_Color");
        private static readonly int BodyTexture = Shader.PropertyToID("_MainTex");
        private static readonly int BodyFlash = Shader.PropertyToID("_Flash");
        private static readonly int BodyFlashAmount = Shader.PropertyToID("_FlashAmount");
        private static readonly int BodyCutoff = Shader.PropertyToID("_Cutoff");
        private static readonly int BodyCull = Shader.PropertyToID("_Cull");
        private static readonly int BodyFog = Shader.PropertyToID("_Fog");
        private static readonly int BodyUnlit = Shader.PropertyToID("_Unlit");
        private static readonly int SrcBlend = Shader.PropertyToID("_SrcBlend");
        private static readonly int DstBlend = Shader.PropertyToID("_DstBlend");

        private readonly StageModel model;
        private readonly Transform rig;
        private readonly Dictionary<string, Transform> parts = new();
        private readonly Dictionary<string, List<Transform>> regionParts = new();
        private readonly Dictionary<string, AnimationState> states = new();
        private readonly List<AnimationState> playing = new();
        private readonly List<(Renderer renderer, int index, int property, Color color)> surfaces = new();
        private readonly List<Renderer> renderers = new();
        /// <summary>Each renderer's own materials, and the plain lit copies that fade, flash or shift.</summary>
        private readonly List<(Renderer renderer, Material[] own, Material[] body)> bodies = new();
        private readonly MaterialPropertyBlock block = new();
        private Dictionary<string, StageAim> aims = new();
        private string shownLook = "";
        private bool shown = true, painted;

        public GameObject Root { get; }
        public Animation Animation { get; }

        public StageNode(StageModel model, GameObject root, StageLook look)
        {
            this.model = model;
            Root = root;
            rig = root.transform.GetChild(0);
            Animation = root.GetComponentInChildren<Animation>(true);
            if (Animation)
            {
                Animation.playAutomatically = false;
                Animation.cullingType = AnimationCullingType.AlwaysAnimate;
                Animation.Stop();
            }
            foreach (var part in root.GetComponentsInChildren<Transform>(true))
                parts.TryAdd(StageModel.PartName(part.name), part);
            var (cast, receive) = model.Shadows;
            foreach (var renderer in root.GetComponentsInChildren<Renderer>(true))
            {
                renderers.Add(renderer);
                renderer.shadowCastingMode = cast ? ShadowCastingMode.On : ShadowCastingMode.Off;
                renderer.receiveShadows = receive;
                if (renderer is SkinnedMeshRenderer skinned) skinned.updateWhenOffscreen = true;
                var materials = renderer.sharedMaterials;
                bodies.Add((renderer, materials, null));
                for (var i = 0; i < materials.Length; i++)
                {
                    if (!materials[i]) continue;
                    foreach (var name in StageModel.ColorProperties)
                    {
                        var id = Shader.PropertyToID(name);
                        if (!materials[i].HasProperty(id)) continue;
                        surfaces.Add((renderer, i, id, materials[i].GetColor(id)));
                        break;
                    }
                }
            }
        }

        public void Lift(float lift) => rig.localPosition = new Vector3(0, lift, 0);

        /// <summary>Hang the parts the spec's aims name from pivots, at rest on the stage's origin.</summary>
        public void BindAims(W.AimPart[] named) => aims = StageAim.Bind(Root.transform, named);

        public void Show(bool visible)
        {
            if (visible == shown) return;
            shown = visible;
            Root.SetActive(visible);
        }

        public bool Shown => shown;
        /// <summary>The parts the spec's aims bound, for checks.</summary>
        public int Aims => aims.Count;

        public void Place(W.Node node)
        {
            Root.transform.SetPositionAndRotation(Wire.Point(node.position), Wire.Turn(node.yaw, node.pitch, node.roll));
            Root.transform.localScale = Vector3.one * (node.scale > 0 ? node.scale : 1);
        }

        /// <summary>A part of the model by its name, as a socket names its bone.</summary>
        public Transform Part(string name) => parts.TryGetValue(StageModel.PartName(name), out var part) ? part : null;

        private List<Transform> PartsOf(string region)
        {
            if (regionParts.TryGetValue(region, out var list)) return list;
            list = new List<Transform>();
            foreach (var (name, part) in parts)
                if ((model.RegionOf.TryGetValue(name, out var owner) ? owner : "") == region) list.Add(part);
            return regionParts[region] = list;
        }

        private AnimationState State(string take, string region, int use)
        {
            var key = take + "\u0001" + (region ?? "*") + "\u0001" + use;
            if (states.TryGetValue(key, out var state)) return state;
            var clip = Animation.GetClip(take);
            if (!clip) return null;
            Animation.AddClip(clip, key);
            state = Animation[key];
            if (region != null)
                foreach (var part in PartsOf(region)) state.AddMixingTransform(part, false);
            state.layer = 0;
            state.speed = 0;
            state.wrapMode = WrapMode.ClampForever;
            return states[key] = state;
        }

        /// <summary>
        /// Sample pose layers. Each blends over the layers below it with its weight, on the bones of
        /// its mask or every bone: in each bone region a layer shows its weight less what the
        /// layers above it cover there (engine-driver-babylon-lite/src/models.ts `poseSamples`).
        /// </summary>
        public void Pose(W.PoseLayer[] layers)
        {
            if (!Animation || layers == null) return;
            var regions = model.Regions;
            var masked = regions.Length > 1;
            var shares = new float[layers.Length, regions.Length];
            for (var r = 0; r < regions.Length; r++)
            {
                var showing = 1f;
                for (var index = layers.Length - 1; index >= 0 && showing > 0.001f; index--)
                {
                    var layer = layers[index];
                    if (layer.weight <= 0 || !model.TakeOf.ContainsKey(layer.clip ?? "")) continue;
                    var mask = layer.mask ?? "";
                    // Without mask blending a masked layer is left out.
                    if (mask != "" && (mask != regions[r] || !masked)) continue;
                    shares[index, r] = layer.weight * showing;
                    showing *= 1 - Mathf.Min(1, layer.weight);
                }
            }
            foreach (var state in playing)
            {
                state.enabled = false;
                state.weight = 0;
            }
            playing.Clear();
            var uses = new Dictionary<string, int>();
            for (var index = 0; index < layers.Length; index++)
            {
                var layer = layers[index];
                if (!model.TakeOf.TryGetValue(layer.clip ?? "", out var take)) continue;
                var duration = model.Seconds[take];
                var seconds = layer.loop
                    ? Mathf.Repeat(Mathf.Max(0, layer.seconds), duration > 0 ? duration : 1)
                    : Mathf.Clamp(layer.seconds, 0, duration);
                var uniform = true;
                for (var r = 1; r < regions.Length; r++) uniform &= Mathf.Approximately(shares[index, r], shares[index, 0]);
                if (!masked || uniform)
                {
                    if (shares[index, 0] > 0) Play(take, null, seconds, shares[index, 0], uses);
                    continue;
                }
                for (var r = 0; r < regions.Length; r++)
                    if (shares[index, r] > 0) Play(take, regions[r], seconds, shares[index, r], uses);
            }
            Animation.Sample();
        }

        private void Play(string take, string region, float seconds, float weight, Dictionary<string, int> uses)
        {
            var key = take + "\u0001" + region;
            uses.TryGetValue(key, out var use);
            uses[key] = use + 1;
            var state = State(take, region, use);
            if (state == null) return;
            state.enabled = true;
            state.weight = weight;
            state.time = seconds;
            playing.Add(state);
        }

        /// <summary>Turn the parts the aims name toward their targets, after the pose.</summary>
        public void Aim(W.PartAim[] frame)
        {
            foreach (var (name, part) in aims)
            {
                var found = false;
                foreach (var aim in frame ?? Array.Empty<W.PartAim>())
                {
                    if (aim.part != name) continue;
                    part.Aim(Wire.Point(aim.target));
                    found = true;
                    break;
                }
                if (!found) part.Rest();
            }
        }

        /// <summary>
        /// Multiply `tint` into the surface colours. A body that fades, flashes or shifts its
        /// textures is drawn with plain lit copies of its materials (StageBody): its own glTF
        /// materials have no fade, overlay or offset that every build keeps.
        /// </summary>
        public void Look(W.Node node)
        {
            var offset = node.textureOffset;
            var opacity = Mathf.Clamp01(node.opacity);
            var flashAmount = Mathf.Clamp01(node.flashAmount);
            var key = $"{node.tint}/{opacity}/{node.flashColor}/{flashAmount}/{offset.u}/{offset.v}";
            if (key == shownLook) return;
            shownLook = key;
            var multiply = string.IsNullOrEmpty(node.tint) ? Color.white : Wire.Hex(node.tint);
            var paint = model.Clear || opacity < 0.999f || flashAmount > 0 || offset.u != 0 || offset.v != 0;
            if (!paint)
            {
                if (painted)
                    foreach (var (renderer, own, _) in bodies) renderer.sharedMaterials = own;
                painted = false;
                foreach (var (renderer, index, property, color) in surfaces)
                {
                    var tinted = color * multiply;
                    tinted.a = color.a;
                    renderer.GetPropertyBlock(block, index);
                    block.SetColor(property, tinted);
                    renderer.SetPropertyBlock(block, index);
                }
                return;
            }
            var flash = Wire.Hex(node.flashColor);
            var fade = opacity < 0.999f;
            for (var b = 0; b < bodies.Count; b++)
            {
                var (renderer, own, made) = bodies[b];
                if (made == null)
                {
                    made = new Material[own.Length];
                    for (var i = 0; i < own.Length; i++) made[i] = BodyOf(own[i]);
                    bodies[b] = (renderer, own, made);
                }
                if (!painted)
                {
                    renderer.sharedMaterials = made;
                    for (var i = 0; i < made.Length; i++) renderer.SetPropertyBlock(null, i);
                }
                for (var i = 0; i < made.Length; i++)
                {
                    var material = made[i];
                    var color = BaseColor(own[i]) * multiply;
                    color.a = BaseColor(own[i]).a * opacity;
                    material.SetColor(BodyColor, color);
                    material.SetColor(BodyFlash, flash);
                    material.SetFloat(BodyFlashAmount, flashAmount);
                    // V runs down the image in the contract, as in glTF; Unity's runs up.
                    material.SetTextureOffset(BodyTexture, new Vector2(offset.u, -offset.v));
                    // A surface that blends of its own (glTF `BLEND`) keeps blending.
                    var blend = fade || (own[i] && own[i].renderQueue >= (int)RenderQueue.Transparent);
                    material.SetFloat(SrcBlend, (float)(blend ? BlendMode.SrcAlpha : BlendMode.One));
                    material.SetFloat(DstBlend, (float)(blend ? BlendMode.OneMinusSrcAlpha : BlendMode.Zero));
                    material.renderQueue = (int)(blend ? RenderQueue.Transparent : RenderQueue.Geometry);
                }
            }
            painted = true;
        }

        private static Color BaseColor(Material material)
        {
            if (!material) return Color.white;
            foreach (var name in StageModel.ColorProperties)
                if (material.HasProperty(name)) return material.GetColor(name);
            return Color.white;
        }

        private Material BodyOf(Material own)
        {
            var body = new Material(model.Body) { hideFlags = HideFlags.DontSave, name = (own ? own.name : "surface") + " body" };
            body.SetFloat(BodyFog, model.Clear ? 0 : 1);
            if (!own) return body;
            // glTF's unlit surfaces (KHR_materials_unlit) show their colour as it is.
            body.SetFloat(BodyUnlit, own.shader && own.shader.name.IndexOf("unlit", StringComparison.OrdinalIgnoreCase) >= 0 ? 1 : 0);
            foreach (var name in StageModel.TextureProperties)
            {
                if (!own.HasProperty(name) || !own.GetTexture(name)) continue;
                body.SetTexture(BodyTexture, own.GetTexture(name));
                break;
            }
            body.SetFloat(BodyCutoff, own.IsKeywordEnabled("_ALPHATEST_ON") && own.HasProperty("alphaCutoff") ? own.GetFloat("alphaCutoff") : -1);
            body.SetFloat(BodyCull, own.HasProperty("_CullMode") ? own.GetFloat("_CullMode") : (float)CullMode.Back);
            return body;
        }

        public void Dispose()
        {
            foreach (var (_, _, made) in bodies)
                if (made != null)
                    foreach (var material in made) Wire.Release(material);
            bodies.Clear();
        }
    }
}
