using System;
using System.Collections.Generic;
using UnityEngine;
using W = RunAndRaid.UnityHost.StageContract;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// The hero finish (`ModelSpec.finish` key `hero`) from the plain values its parameters carry,
    /// as src/platform/browser/babylon/actors/character-finishes.ts applies it: with the
    /// `characterFinish` strength, lit glTF surfaces polish toward the finish's roughness, and the
    /// outfit's metal mask gives the named material its metal and roughness channels. The model's
    /// materials are copied, so the imported asset keeps its own. Stand-in equipment of models
    /// without their own is not drawn here.
    /// </summary>
    internal sealed class StageFinish : IDisposable
    {
        public const string HeroKey = "hero";
        /// <summary>The finish keys the stage applies, for the host's first message.</summary>
        public static readonly string[] Keys = { HeroKey };
        /// <summary>The keyword glTFast's shader reads the metal-roughness image under.</summary>
        public const string MaskKeyword = "_METALLICGLOSSMAP";
        private static readonly int Roughness = Shader.PropertyToID("roughnessFactor");
        private static readonly int Metallic = Shader.PropertyToID("metallicFactor");
        private static readonly int MetalRoughness = Shader.PropertyToID("metallicRoughnessTexture");

        [Serializable] private sealed class Parameters { public string hero, outfit; public bool authored; public Surface surface; }
        [Serializable] private sealed class Surface { public float highlight, roughness; public Mask mask; }
        [Serializable] private sealed class Mask { public string material, url, asset; }

        private sealed class Lit
        {
            public Material Material;
            public float Roughness, Metallic;
            public bool Masked, OwnMask;
        }

        private readonly Surface surface;
        private readonly Texture2D mask;
        private readonly Dictionary<Material, Lit> copies = new();
        private float amount = -1;

        private StageFinish(Surface surface, Texture2D mask)
        {
            this.surface = surface;
            this.mask = mask;
        }

        /// <summary>The finish a model spec asks for, or none when the stage does not apply it.</summary>
        public static StageFinish For(W.Model spec)
        {
            if (spec.finishKey != HeroKey || string.IsNullOrEmpty(spec.finishParameters)) return null;
            var parameters = JsonUtility.FromJson<Parameters>(spec.finishParameters);
            if (parameters?.surface == null) return null;
            var asset = parameters.surface.mask?.asset;
            var mask = string.IsNullOrEmpty(asset) ? null : Resources.Load<Texture2D>("StageImages/" + asset);
            if (!string.IsNullOrEmpty(asset) && !mask)
                Debug.LogWarning($"Raid Unity stage has no metal mask '{asset}'; the finish only polishes.");
            return new StageFinish(parameters.surface, mask);
        }

        /// <summary>Whether the finish has a metal mask and found the material it names, for checks.</summary>
        public bool Masks
        {
            get
            {
                foreach (var lit in copies.Values) if (lit.Masked) return true;
                return false;
            }
        }

        /// <summary>Give a renderer of a model copy the model's own copies of its lit glTF materials.</summary>
        public void Dress(Renderer renderer)
        {
            var materials = renderer.sharedMaterials;
            var changed = false;
            for (var i = 0; i < materials.Length; i++)
            {
                var own = materials[i];
                if (!own || !own.HasProperty(Roughness)) continue;
                if (!copies.TryGetValue(own, out var lit))
                {
                    var copy = new Material(own) { name = own.name, hideFlags = HideFlags.DontSave };
                    lit = new Lit
                    {
                        Material = copy,
                        Roughness = own.GetFloat(Roughness),
                        Metallic = own.HasProperty(Metallic) ? own.GetFloat(Metallic) : 0,
                        OwnMask = own.IsKeywordEnabled(MaskKeyword),
                        Masked = mask && surface.mask != null && own.name == surface.mask.material,
                    };
                    copies[own] = lit;
                    copies[copy] = lit;
                    if (amount >= 0) Apply(lit);
                }
                materials[i] = lit.Material;
                changed = true;
            }
            if (changed) renderer.sharedMaterials = materials;
        }

        /// <summary>The finish at a strength from 0 (the model's own surfaces) to 1.</summary>
        public void SetStrength(float strength)
        {
            if (Mathf.Approximately(strength, amount)) return;
            amount = strength;
            var seen = new HashSet<Lit>();
            foreach (var lit in copies.Values)
                if (seen.Add(lit)) Apply(lit);
        }

        private void Apply(Lit lit)
        {
            var material = lit.Material;
            material.SetFloat(Metallic, lit.Metallic);
            material.SetFloat(Roughness, lit.Roughness);
            if (lit.Masked && !lit.OwnMask)
            {
                material.SetTexture(MetalRoughness, null);
                material.DisableKeyword(MaskKeyword);
            }
            // A surface with metal channels of its own keeps them.
            if (amount <= 0 || lit.OwnMask) return;
            if (lit.Masked)
            {
                // glTF channels: roughness in green, metal in blue.
                material.SetTexture(MetalRoughness, mask);
                material.EnableKeyword(MaskKeyword);
                material.SetFloat(Metallic, amount);
                material.SetFloat(Roughness, 1);
                return;
            }
            var polished = Mathf.Min(lit.Roughness, surface.roughness);
            material.SetFloat(Roughness, lit.Roughness + (polished - lit.Roughness) * amount);
        }

        public void Dispose()
        {
            var seen = new HashSet<Material>();
            foreach (var lit in copies.Values)
                if (seen.Add(lit.Material)) Wire.Release(lit.Material);
            copies.Clear();
        }
    }
}
