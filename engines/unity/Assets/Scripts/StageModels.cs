using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using UnityEngine;
using UnityEngine.Rendering;
using W = RunAndRaid.UnityHost.StageContract;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// One `ModelSpec` of the stage: the imported model its `asset` names under
    /// Resources/StageModels, or a grey stand-in when the project has no such asset. It measures
    /// the model once and keeps copies for the nodes that show it.
    /// </summary>
    internal sealed class StageModel : IDisposable
    {
        /// <summary>The base colour of glTF materials and of Unity's own, in the order they are tried.</summary>
        internal static readonly string[] ColorProperties = { "baseColorFactor", "_BaseColor", "_Color" };

        public string Id => spec.id;
        /// <summary>The spec as JSON: a model asked for again with the same spec is kept.</summary>
        public string Key { get; }
        public W.ModelReport Report { get; }
        /// <summary>Whether the project had no asset for the model and shows a stand-in.</summary>
        public bool StandIn => !prefab;

        private readonly W.Model spec;
        private readonly GameObject prefab;
        private readonly Transform parent;
        private readonly StageLook look;
        private readonly Material standIn;
        /// <summary>Clip names a pose layer can use, mapped to the source take.</summary>
        internal readonly Dictionary<string, string> TakeOf = new();
        internal readonly Dictionary<string, float> Seconds = new();
        /// <summary>"" for the rest of the body, then each mask by name.</summary>
        internal readonly string[] Regions;
        /// <summary>The region of each part by its matching name. Parts no mask claims are the rest.</summary>
        internal readonly Dictionary<string, string> RegionOf = new();
        private readonly float lift;
        private readonly List<StageNode> free = new();
        private readonly List<StageNode> made = new();

        public StageModel(W.Model spec, Transform parent, StageLook look, Shader lit)
        {
            this.spec = spec;
            this.parent = parent;
            this.look = look;
            Key = JsonUtility.ToJson(spec);
            prefab = string.IsNullOrEmpty(spec.asset) ? null : Resources.Load<GameObject>("StageModels/" + spec.asset);
            if (!prefab) standIn = new Material(lit) { color = new Color(0.6f, 0.64f, 0.68f), hideFlags = HideFlags.DontSave };
            var masks = look.Blend ? spec.masks ?? Array.Empty<W.BoneMask>() : Array.Empty<W.BoneMask>();
            Regions = new string[masks.Length + 1];
            Regions[0] = "";
            for (var i = 0; i < masks.Length; i++) Regions[i + 1] = masks[i].name;

            var first = new StageNode(this, Instantiate(), look);
            made.Add(first);
            var box = Measure(first);
            lift = spec.keepOrigin ? 0 : -box.min.y;
            first.Lift(lift);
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
                edges = Array.Empty<W.BoneEdge>(),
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

        private GameObject Instantiate()
        {
            var root = new GameObject(spec.id);
            root.transform.SetParent(parent, false);
            var rig = new GameObject("rig").transform;
            rig.SetParent(root.transform, false);
            rig.localScale = Vector3.one * spec.scale;
            if (prefab)
            {
                UnityEngine.Object.Instantiate(prefab, rig, false);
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
            foreach (var node in made) Wire.Release(node.Root);
            made.Clear();
            free.Clear();
            Wire.Release(standIn);
        }
    }

    /// <summary>
    /// One copy of a model in the scene. Pose layers are applied with legacy Animation states, one
    /// for each clip, bone region and use in the frame, as the Babylon Lite driver mixes its groups.
    /// </summary>
    internal sealed class StageNode
    {
        private readonly StageModel model;
        private readonly Transform rig;
        private readonly Dictionary<string, Transform> parts = new();
        private readonly Dictionary<string, List<Transform>> regionParts = new();
        private readonly Dictionary<string, AnimationState> states = new();
        private readonly List<AnimationState> playing = new();
        private readonly List<(Renderer renderer, int index, int property, Color color)> surfaces = new();
        private readonly List<Renderer> renderers = new();
        private readonly MaterialPropertyBlock block = new();
        private string shownLook = "";
        private bool shown = true;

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

        public void Show(bool visible)
        {
            if (visible == shown) return;
            shown = visible;
            Root.SetActive(visible);
        }

        public void Place(W.Node node) =>
            Root.transform.SetPositionAndRotation(Wire.Point(node.position), Wire.Turn(node.yaw, node.pitch, node.roll));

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

        /// <summary>
        /// Multiply `tint` into the surface colours and move them toward a flash. A body fading out
        /// below about a third of its opacity is hidden: the glTF materials have no fade.
        /// </summary>
        public void Look(string tint, float opacity, string flashColor, float flashAmount)
        {
            var key = $"{tint}/{opacity >= 0.35f}/{flashColor}/{flashAmount}";
            if (key == shownLook) return;
            shownLook = key;
            foreach (var renderer in renderers) renderer.enabled = opacity >= 0.35f;
            var multiply = string.IsNullOrEmpty(tint) ? Color.white : Wire.Hex(tint);
            var flash = Wire.Hex(flashColor);
            foreach (var (renderer, index, property, color) in surfaces)
            {
                var painted = color * multiply;
                if (flashAmount > 0) painted = Color.Lerp(painted, flash, Mathf.Clamp01(flashAmount));
                painted.a = color.a;
                renderer.GetPropertyBlock(block, index);
                block.SetColor(property, painted);
                renderer.SetPropertyBlock(block, index);
            }
        }
    }
}
