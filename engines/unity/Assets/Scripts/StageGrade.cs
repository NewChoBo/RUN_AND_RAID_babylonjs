using UnityEngine;
using W = RunAndRaid.UnityHost.StageContract;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// Built-in pipeline image effect that applies the stage's grading levels and, with
    /// post-processing, its bloom and vignette (battle-lighting.ts).
    /// </summary>
    [RequireComponent(typeof(Camera))]
    internal sealed class StageGrade : MonoBehaviour
    {
        private const int GradePass = 0, BrightPass = 1, DownPass = 2, UpPass = 3;
        private static readonly int BloomTexture = Shader.PropertyToID("_Bloom");
        private Material material;
        private float bloomWeight, bloomScale = 0.5f;
        private int bloomSteps = 4;
        private readonly RenderTexture[] chain = new RenderTexture[8];

        // Not named like a host method: the web host's SendMessage reaches every component here.
        public void Grade(W.LightLevels levels, W.LightLevels accents, W.Vignette vignette, W.Bloom bloom, bool post)
        {
            if (!material) material = new Material(Resources.Load<Shader>("StageGrade")) { hideFlags = HideFlags.DontSave };
            material.SetFloat("_Exposure", levels.exposure);
            material.SetFloat("_Contrast", levels.contrast);
            material.SetFloat("_Saturation", levels.saturation);
            material.SetFloat("_ToneMapping", levels.toneMapping ? 1 : 0);
            material.SetFloat("_VignetteWeight", post ? accents.vignetteWeight : 0);
            material.SetFloat("_VignetteStretch", vignette.stretch);
            var color = vignette.color ?? new float[] { 0, 0, 0, 0 };
            material.SetVector("_VignetteColor", color.Length >= 3 ? new Vector4(color[0], color[1], color[2], 1) : Vector4.zero);
            bloomWeight = post ? accents.bloomWeight : 0;
            material.SetFloat("_BloomThreshold", bloom.threshold);
            material.SetFloat("_BloomWeight", bloomWeight);
            bloomScale = Mathf.Clamp(bloom.scale, 0.125f, 1);
            // Babylon's kernel is a blur width in pixels; each halving doubles the reach.
            bloomSteps = Mathf.Clamp(Mathf.RoundToInt(Mathf.Log(Mathf.Max(2, bloom.kernel), 2)) - 1, 1, chain.Length);
        }

        private void OnRenderImage(RenderTexture source, RenderTexture destination)
        {
            if (!material)
            {
                Graphics.Blit(source, destination);
                return;
            }
            var steps = 0;
            if (bloomWeight > 0)
            {
                int width = Mathf.Max(1, (int)(source.width * bloomScale)), height = Mathf.Max(1, (int)(source.height * bloomScale));
                chain[0] = RenderTexture.GetTemporary(width, height, 0, source.format);
                Graphics.Blit(source, chain[0], material, BrightPass);
                steps = 1;
                for (; steps < bloomSteps; steps++)
                {
                    width = Mathf.Max(1, width / 2);
                    height = Mathf.Max(1, height / 2);
                    chain[steps] = RenderTexture.GetTemporary(width, height, 0, source.format);
                    Graphics.Blit(chain[steps - 1], chain[steps], material, DownPass);
                }
                for (var step = steps - 1; step > 0; step--) Graphics.Blit(chain[step], chain[step - 1], material, UpPass);
                material.SetTexture(BloomTexture, chain[0]);
            }
            else material.SetTexture(BloomTexture, Texture2D.blackTexture);
            Graphics.Blit(source, destination, material, GradePass);
            for (var step = 0; step < steps; step++)
            {
                RenderTexture.ReleaseTemporary(chain[step]);
                chain[step] = null;
            }
        }

        private void OnDestroy() => Wire.Release(material);
    }
}
