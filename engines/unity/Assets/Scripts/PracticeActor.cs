using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using UnityEngine;
using UnityEngine.Rendering;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// One imported glTF model. Applies the shared pose layers with legacy Animation states:
    /// the body take on layer 0 (with the previous take while it fades out) and the stride on the
    /// leg bones on layer 1, matching the Three and Babylon samplers.
    /// </summary>
    internal sealed class PracticeActor
    {
        // Same bones as src/presentation/actors/hero-rig.ts plus the hips above the thighs.
        private static readonly Regex LegNode = new(@"^(Bip001(?: Pelvis)?|Bip001 [LR] (Thigh|Calf|Foot|Toe0(Nub)?))$");
        private static readonly Regex Thigh = new(@"^Bip001 [LR] Thigh$");
        private const string Legs = "#legs";
        private static readonly int BaseColor = Shader.PropertyToID("baseColorFactor");

        private readonly Animation animation;
        private readonly bool layered;
        private readonly List<(Renderer renderer, int index, Color color)> surfaces = new();
        private readonly List<Material> owned = new();
        private readonly MaterialPropertyBlock block = new();
        private readonly bool originalMaterials;

        public GameObject Root { get; }
        public PracticeContract.Clip[] Clips { get; }
        /// <summary>Model-space bounds at the bind pose.</summary>
        public PracticeContract.Box Box { get; }

        public PracticeActor(string name, PracticeLook look, Shader legacySurface)
        {
            var model = Resources.Load<GameObject>($"PracticeModels/{name}");
            if (!model) throw new InvalidOperationException($"Could not load the {name} model.");
            Root = new GameObject(name);
            var instance = UnityEngine.Object.Instantiate(model, Root.transform);
            animation = instance.GetComponentInChildren<Animation>();
            animation.playAutomatically = false;
            animation.Stop();
            var clips = new List<PracticeContract.Clip>();
            var names = new List<string>();
            foreach (AnimationState state in animation)
            {
                clips.Add(new PracticeContract.Clip { name = state.name, length = state.length });
                names.Add(state.name);
            }
            Clips = clips.ToArray();

            var legs = new HashSet<Transform>();
            foreach (var node in instance.GetComponentsInChildren<Transform>())
            {
                var bone = node.name.Replace('_', ' ');
                if (LegNode.IsMatch(bone)) legs.Add(node);
                if (!Thigh.IsMatch(bone)) continue;
                for (var parent = node.parent; parent && parent.name.Replace('_', ' ').StartsWith("Bip001"); parent = parent.parent)
                    legs.Add(parent);
            }
            layered = look.Blend && legs.Count > 0;
            if (layered)
            {
                foreach (var clipName in names)
                {
                    animation.AddClip(animation.GetClip(clipName), clipName + Legs);
                    var state = animation[clipName + Legs];
                    foreach (var bone in legs) state.AddMixingTransform(bone, false);
                    state.layer = 1;
                }
            }

            originalMaterials = look.Materials;
            var bounds = new Bounds();
            var first = true;
            foreach (var renderer in instance.GetComponentsInChildren<Renderer>())
            {
                renderer.shadowCastingMode = look.Shadows ? ShadowCastingMode.On : ShadowCastingMode.Off;
                renderer.receiveShadows = look.Shadows;
                if (renderer is SkinnedMeshRenderer skinned) skinned.updateWhenOffscreen = true;
                var source = renderer.sharedMaterials;
                for (var i = 0; i < source.Length; i++)
                {
                    if (originalMaterials)
                    {
                        surfaces.Add((renderer, i, source[i].HasProperty(BaseColor) ? source[i].GetColor(BaseColor) : Color.white));
                        continue;
                    }
                    // The earlier practice look: one flat lit shader with the base texture only.
                    var surface = new Material(legacySurface) { mainTexture = source[i].mainTexture };
                    owned.Add(surface);
                    source[i] = surface;
                }
                if (!originalMaterials) renderer.sharedMaterials = source;
                if (first) bounds = renderer.bounds;
                else bounds.Encapsulate(renderer.bounds);
                first = false;
            }
            Box = new PracticeContract.Box
            {
                halfWidth = bounds.extents.x,
                halfDepth = bounds.extents.z,
                height = bounds.max.y - Root.transform.position.y,
            };
        }

        public void Draw(PracticeContract.Actor actor, Color tint)
        {
            Root.transform.position = actor.position;
            if (actor.hasYaw) Root.transform.rotation = Quaternion.Euler(0, actor.yaw * Mathf.Rad2Deg, 0);
            Root.SetActive(actor.visible && !string.IsNullOrEmpty(actor.body?.clip));
            if (!Root.activeSelf) return;
            Pose(actor);
            foreach (var (renderer, index, color) in surfaces)
            {
                renderer.GetPropertyBlock(block, index);
                block.SetColor(BaseColor, color * tint);
                renderer.SetPropertyBlock(block, index);
            }
            if (!originalMaterials)
                foreach (var material in owned) material.color = tint;
        }

        private void Pose(PracticeContract.Actor actor)
        {
            foreach (AnimationState state in animation)
            {
                state.enabled = false;
                state.weight = 0;
            }
            var body = actor.body;
            if (!layered)
            {
                Enable(body.clip, body.seconds, body.loop, 1);
                animation.Sample();
                return;
            }
            var fade = actor.fade;
            var fading = fade != null && fade.weight > 0 && !string.IsNullOrEmpty(fade.clip);
            Enable(body.clip, body.seconds, body.loop, fading ? fade.weight : 1);
            if (fading) Enable(fade.clip, fade.seconds, fade.loop, 1 - fade.weight);
            if (!string.IsNullOrEmpty(actor.legs?.clip))
                Enable(actor.legs.clip + Legs, actor.legs.seconds, actor.legs.loop, 1);
            else if (fading && !fade.legs)
                // The stride carried on under the attack, so the legs skip the fade.
                Enable(body.clip + Legs, body.seconds, body.loop, 1);
            animation.Sample();
        }

        private void Enable(string name, float seconds, bool loop, float weight)
        {
            var state = animation[name];
            if (state == null || state.length <= 0) return;
            state.enabled = true;
            state.weight = weight;
            state.time = loop ? Mathf.Repeat(seconds, state.length) : Mathf.Clamp(seconds, 0, state.length);
        }

        public void Dispose()
        {
            foreach (var material in owned) UnityEngine.Object.Destroy(material);
            UnityEngine.Object.Destroy(Root);
        }
    }
}
