using UnityEngine;

namespace RunAndRaid.UnityHost
{
    /// <summary>Built-in pipeline image effect that applies the shared battle grading levels.</summary>
    [RequireComponent(typeof(Camera))]
    internal sealed class PracticeGrade : MonoBehaviour
    {
        private Material material;

        // Not named Configure: the web host's SendMessage reaches every component on this object.
        public void Apply(PracticeContract.Lighting lighting)
        {
            material = new Material(Resources.Load<Shader>("PracticeGrade"));
            var levels = lighting.levels;
            var vignette = lighting.enhanced.vignette;
            material.SetFloat("_Exposure", levels.exposure);
            material.SetFloat("_Contrast", levels.contrast);
            material.SetFloat("_Saturation", levels.saturation);
            material.SetFloat("_ToneMapping", lighting.toneMapping ? 1 : 0);
            material.SetFloat("_VignetteWeight", levels.vignetteWeight);
            material.SetFloat("_VignetteStretch", vignette.stretch);
            material.SetVector("_VignetteColor", new Vector4(vignette.color[0], vignette.color[1], vignette.color[2], 1));
        }

        private void OnRenderImage(RenderTexture source, RenderTexture destination)
        {
            if (material) Graphics.Blit(source, destination, material);
            else Graphics.Blit(source, destination);
        }

        private void OnDestroy()
        {
            if (material) Destroy(material);
        }
    }
}
