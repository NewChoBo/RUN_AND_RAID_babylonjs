using UnityEngine;
using W = RunAndRaid.UnityHost.StageContract;

namespace RunAndRaid.UnityHost
{
    /// <summary>Built-in pipeline image effect that applies the stage's grading levels.</summary>
    [RequireComponent(typeof(Camera))]
    internal sealed class StageGrade : MonoBehaviour
    {
        private Material material;

        // Not named like a host method: the web host's SendMessage reaches every component here.
        public void Grade(W.LightLevels levels, W.Vignette vignette)
        {
            if (!material) material = new Material(Resources.Load<Shader>("StageGrade")) { hideFlags = HideFlags.DontSave };
            material.SetFloat("_Exposure", levels.exposure);
            material.SetFloat("_Contrast", levels.contrast);
            material.SetFloat("_Saturation", levels.saturation);
            material.SetFloat("_ToneMapping", levels.toneMapping ? 1 : 0);
            material.SetFloat("_VignetteWeight", levels.vignetteWeight);
            material.SetFloat("_VignetteStretch", vignette.stretch);
            var color = vignette.color ?? new float[] { 0, 0, 0, 0 };
            material.SetVector("_VignetteColor", color.Length >= 3 ? new Vector4(color[0], color[1], color[2], 1) : Vector4.zero);
        }

        private void OnRenderImage(RenderTexture source, RenderTexture destination)
        {
            if (material) Graphics.Blit(source, destination, material);
            else Graphics.Blit(source, destination);
        }

        private void OnDestroy() => Wire.Release(material);
    }
}
