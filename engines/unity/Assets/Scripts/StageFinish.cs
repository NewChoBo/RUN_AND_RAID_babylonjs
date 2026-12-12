using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using W = RunAndRaid.UnityHost.StageContract;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// A finish (`ModelSpec.finish`) the stage applies to the copies of a model: it gives their
    /// renderers the model's own copies of its materials and follows the options that set its
    /// strength. The imported asset keeps its own materials.
    /// </summary>
    internal abstract class StageFinish : IDisposable
    {
        /// <summary>The finish keys the stage applies, for the host's first message.</summary>
        public static readonly string[] Keys = { HeroFinish.Key, ClassicFinish.Key };

        /// <summary>The finish a model spec asks for, or none when the stage does not apply it.</summary>
        public static StageFinish For(W.Model spec, Shader lit) => spec.finishKey switch
        {
            HeroFinish.Key => HeroFinish.Read(spec),
            ClassicFinish.Key => ClassicFinish.Read(spec, lit),
            _ => null,
        };

        /// <summary>Whether the finish has a metal mask and found the material it names, for checks.</summary>
        public virtual bool Masks => false;

        /// <summary>Give a renderer of a model copy the model's own copies of its materials.</summary>
        public abstract void Dress(Renderer renderer);

        /// <summary>Follow the graphics options that set the finish's strength.</summary>
        public abstract void Follow(W.Options options);

        public abstract void Dispose();

        /// <summary>How far a graphics strength moves a look from plain (0) to full (1).</summary>
        public static float Strength(string strength) => strength switch
        {
            "off" => 0,
            "weak" => 0.3f,
            "strong" => 1,
            _ => 0.65f,
        };
    }

    /// <summary>
    /// The hero finish (`hero`) from the plain values its parameters carry, as
    /// src/platform/browser/babylon/actors/character-finishes.ts applies it: with the
    /// `characterFinish` strength, lit glTF surfaces polish toward the finish's roughness, and the
    /// outfit's metal mask gives the named material its metal and roughness channels. Stand-in
    /// equipment of models without their own is not drawn here.
    /// </summary>
    internal sealed class HeroFinish : StageFinish
    {
        public const string Key = "hero";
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

        private HeroFinish(Surface surface, Texture2D mask)
        {
            this.surface = surface;
            this.mask = mask;
        }

        public static HeroFinish Read(W.Model spec)
        {
            if (string.IsNullOrEmpty(spec.finishParameters)) return null;
            var parameters = JsonUtility.FromJson<Parameters>(spec.finishParameters);
            if (parameters?.surface == null) return null;
            var url = parameters.surface.mask?.url;
            var mask = string.IsNullOrEmpty(url) ? null : StageAssets.Image(url);
            if (!string.IsNullOrEmpty(url) && !mask)
                Debug.LogWarning($"Raid Unity stage has no metal mask '{url}'; the finish only polishes.");
            return new HeroFinish(parameters.surface, mask);
        }

        public override bool Masks
        {
            get
            {
                foreach (var lit in copies.Values) if (lit.Masked) return true;
                return false;
            }
        }

        public override void Dress(Renderer renderer)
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

        public override void Follow(W.Options options)
        {
            var strength = Strength(options.characterFinish);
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

        public override void Dispose()
        {
            var seen = new HashSet<Material>();
            foreach (var lit in copies.Values)
                if (seen.Add(lit.Material)) Wire.Release(lit.Material);
            copies.Clear();
        }
    }

    /// <summary>
    /// The classic surfaces finish (`surfaces.classic`), as
    /// packages/engine-driver-babylon/src/classic-surfaces.ts applies it: each lit, opaque glTF
    /// material is drawn by StageLit, Babylon's StandardMaterial lighting, over the same colour
    /// and relief images. Matte surfaces get a faint grey highlight and the rest their colour at
    /// the finish's `sheen`; the relief follows the `surfaceRelief` strength and is off at `off`.
    /// Vertex colours tint the surface as the shown colours they were painted as.
    /// </summary>
    internal sealed class ClassicFinish : StageFinish
    {
        public const string Key = "surfaces.classic";
        /// <summary>A material at or above this roughness was matte stone when it was baked.</summary>
        private const float MatteRoughness = 0.9f;
        private static readonly Color MatteHighlight = new(0.04f, 0.04f, 0.03f);
        private static readonly int Roughness = Shader.PropertyToID("roughnessFactor");
        private static readonly int BaseColor = Shader.PropertyToID("baseColorFactor");
        private static readonly int BaseTexture = Shader.PropertyToID("baseColorTexture");
        private static readonly int BaseTextureTransform = Shader.PropertyToID("baseColorTexture_ST");
        private static readonly int NormalTexture = Shader.PropertyToID("normalTexture");
        private static readonly int NormalScale = Shader.PropertyToID("normalTexture_scale");
        private static readonly int GltfCull = Shader.PropertyToID("_CullMode");
        private static readonly int Relief = Shader.PropertyToID("_Relief");

        [Serializable] private sealed class Parameters { public float sheen; }

        private readonly Shader lit;
        private readonly float sheen;
        private readonly Dictionary<(Material, bool), (Material material, float relief)> copies = new();
        private float amount = -1;

        private ClassicFinish(Shader lit, float sheen)
        {
            this.lit = lit;
            this.sheen = sheen;
        }

        public static ClassicFinish Read(W.Model spec, Shader lit)
        {
            var parameters = string.IsNullOrEmpty(spec.finishParameters) ? null : JsonUtility.FromJson<Parameters>(spec.finishParameters);
            return new ClassicFinish(lit, parameters?.sheen ?? 0);
        }

        public override void Dress(Renderer renderer)
        {
            var mesh = renderer is SkinnedMeshRenderer skinned ? skinned.sharedMesh
                : renderer.TryGetComponent<MeshFilter>(out var filter) ? filter.sharedMesh : null;
            var tinted = mesh && mesh.HasVertexAttribute(VertexAttribute.Color);
            var materials = renderer.sharedMaterials;
            var changed = false;
            for (var i = 0; i < materials.Length; i++)
            {
                var own = materials[i];
                if (!Classic(own)) continue;
                if (!copies.TryGetValue((own, tinted), out var copy))
                {
                    copy = Make(own, tinted);
                    copies[(own, tinted)] = copy;
                    if (amount >= 0) copy.material.SetFloat(Relief, copy.relief * amount);
                }
                materials[i] = copy.material;
                changed = true;
            }
            if (changed) renderer.sharedMaterials = materials;
        }

        /// <summary>Lit, opaque glTF surfaces. Unlit, cut-out and blended ones keep their own material.</summary>
        private static bool Classic(Material own) =>
            own && own.shader && own.HasProperty(Roughness) &&
            own.shader.name.IndexOf("unlit", StringComparison.OrdinalIgnoreCase) < 0 &&
            !own.IsKeywordEnabled("_ALPHATEST_ON") && own.renderQueue < (int)RenderQueue.AlphaTest;

        private (Material, float) Make(Material own, bool tinted)
        {
            var material = new Material(lit) { name = own.name + " classic", hideFlags = HideFlags.DontSave };
            // Unity keeps colours as shown; the copy reads the same colour as the glTF material.
            var color = own.HasProperty(BaseColor) ? own.GetColor(BaseColor) : Color.white;
            material.color = color;
            if (own.HasProperty(BaseTexture) && own.GetTexture(BaseTexture))
            {
                material.mainTexture = own.GetTexture(BaseTexture);
                if (own.HasProperty(BaseTextureTransform)) material.SetVector("_MainTex_ST", own.GetVector(BaseTextureTransform));
            }
            material.SetFloat("_Terrain", tinted ? 1 : 0);
            var roughness = own.GetFloat(Roughness);
            var highlight = roughness >= MatteRoughness ? MatteHighlight : new Color(color.r * sheen, color.g * sheen, color.b * sheen);
            material.SetColor("_Highlight", highlight);
            if (own.HasProperty(GltfCull)) material.SetFloat("_Cull", own.GetFloat(GltfCull));
            var relief = 0f;
            if (own.HasProperty(NormalTexture) && own.GetTexture(NormalTexture))
            {
                material.SetTexture("_BumpMap", own.GetTexture(NormalTexture));
                relief = own.HasProperty(NormalScale) ? own.GetFloat(NormalScale) : 1;
            }
            material.SetFloat(Relief, 0);
            return (material, relief);
        }

        public override void Follow(W.Options options)
        {
            var strength = Strength(options.surfaceRelief);
            if (Mathf.Approximately(strength, amount)) return;
            amount = strength;
            foreach (var (material, relief) in copies.Values) material.SetFloat(Relief, relief * amount);
        }

        public override void Dispose()
        {
            foreach (var (material, _) in copies.Values) Wire.Release(material);
            copies.Clear();
        }
    }
}
