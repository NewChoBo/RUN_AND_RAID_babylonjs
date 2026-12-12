using System;
using UnityEngine;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// The files a stage names, baked ahead of time by setup.ps1 (bake-assets.py) under
    /// Resources/StageAssets by their path below the app's `public` folder. A model, a ground
    /// texture or an ink's image is found by its address (`ModelSpec.url`, `TextureSpec.url`), read
    /// the way `bakedAssetKey` (packages/engine-core/src/runtime/stage-requirements.ts) reads it,
    /// so every mode's stage finds its files without a name of its own.
    /// </summary>
    public static class StageAssets
    {
        private const string Folder = "StageAssets";
        private const string Prefix = "assets/";

        /// <summary>
        /// The path below `public` of an address, such as `assets/monsters/green-blob.glb`, or null
        /// for a file the build cannot carry (a player's own model, an empty address).
        /// </summary>
        public static string Key(string url)
        {
            if (string.IsNullOrEmpty(url)) return null;
            var end = url.IndexOfAny(new[] { '?', '#' });
            var path = end < 0 ? url : url.Substring(0, end);
            int at;
            if (path.StartsWith(Prefix, StringComparison.Ordinal)) at = 0;
            else
            {
                var slash = path.IndexOf("/" + Prefix, StringComparison.Ordinal);
                if (slash < 0) return null;
                at = slash + 1;
            }
            if (path.Length <= at + Prefix.Length || path[at + Prefix.Length] == '/') return null;
            try { return Uri.UnescapeDataString(path.Substring(at)); }
            catch (UriFormatException) { return null; }
        }

        /// <summary>Where Resources keeps the file of a path: the folder and the path without its extension.</summary>
        private static string Resource(string key)
        {
            var slash = key.LastIndexOf('/');
            var dot = key.LastIndexOf('.');
            return Folder + "/" + (dot > slash ? key.Substring(0, dot) : key);
        }

        public static GameObject Model(string url)
        {
            var key = Key(url);
            return key == null ? null : Resources.Load<GameObject>(Resource(key));
        }

        public static Texture2D Image(string url)
        {
            var key = Key(url);
            return key == null ? null : Resources.Load<Texture2D>(Resource(key));
        }

        [Serializable] private sealed class Manifest { public string[] files; }

        /// <summary>Every path the build carries, as the page reads them from `stage-assets.json`.</summary>
        public static string[] Files()
        {
            var list = Resources.Load<TextAsset>(Folder + "/stage-assets");
            return list ? JsonUtility.FromJson<Manifest>(list.text)?.files ?? Array.Empty<string>() : Array.Empty<string>();
        }
    }
}
