using System;
using System.Collections.Generic;
using UnityEngine;
using W = RunAndRaid.UnityHost.StageContract;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// The images inks name (`TextureSpec`), imported ahead of time as
    /// Resources/StageImages/&lt;asset&gt;.png and stored as they were painted. An image the
    /// project does not have leaves its inks on their pattern.
    /// </summary>
    internal sealed class StageImages
    {
        private readonly Dictionary<string, (Texture2D texture, bool luminance)> loaded = new();
        private readonly HashSet<string> missing = new();

        /// <summary>Load the images a stage or a match lists, by their ids.</summary>
        public void Load(W.Texture[] textures)
        {
            foreach (var spec in textures ?? Array.Empty<W.Texture>())
            {
                if (string.IsNullOrEmpty(spec.id) || loaded.ContainsKey(spec.id)) continue;
                var texture = string.IsNullOrEmpty(spec.asset) ? null : Resources.Load<Texture2D>("StageImages/" + spec.asset);
                if (!texture)
                {
                    if (missing.Add(spec.id)) Debug.LogWarning($"Raid Unity stage has no image '{spec.asset}' for {spec.id}; its inks keep their pattern.");
                    continue;
                }
                loaded[spec.id] = (texture, spec.mask != "alpha");
            }
        }

        /// <summary>A loaded image, and whether it keeps its light in its brightness.</summary>
        public bool TryGet(string id, out Texture2D texture, out bool luminance)
        {
            texture = null;
            luminance = false;
            if (string.IsNullOrEmpty(id) || !loaded.TryGetValue(id, out var image)) return false;
            (texture, luminance) = image;
            return true;
        }

        public int Count => loaded.Count;
    }
}
