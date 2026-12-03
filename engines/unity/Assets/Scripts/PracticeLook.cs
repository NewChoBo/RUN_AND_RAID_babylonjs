using System;
using System.Collections.Generic;
using UnityEngine;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// Look features that can be switched off one at a time to measure their effect.
    /// Native: -raidLookOff materials,ground. Web: ?raidLookOff=materials,ground on the page URL,
    /// or the `look` field of the configuration the web host sends.
    /// </summary>
    public sealed class PracticeLook
    {
        public const string All = "materials,ground,lights,shadows,grade,blend,msaa";
        private readonly HashSet<string> off = new(StringComparer.OrdinalIgnoreCase);

        /// <summary>glTF materials from the model instead of the flat PracticeSurface shader.</summary>
        public bool Materials => !off.Contains("materials");
        /// <summary>Ground texture tiled under the vertex-tinted path, as Babylon and Three draw it.</summary>
        public bool Ground => !off.Contains("ground");
        /// <summary>Sun, rim and hemispheric fill from the shared lighting profile.</summary>
        public bool Lights => !off.Contains("lights");
        public bool Shadows => !off.Contains("shadows");
        /// <summary>Exposure, contrast, saturation and vignette from the shared levels.</summary>
        public bool Grade => !off.Contains("grade");
        /// <summary>Upper/lower body layers and take cross-fades from the shared pose resolver.</summary>
        public bool Blend => !off.Contains("blend");
        public bool Msaa => !off.Contains("msaa");

        public string Disabled => string.Join(",", off);

        public static PracticeLook Read(string configured = null)
        {
            var look = new PracticeLook();
            look.Add(configured);
            var args = Environment.GetCommandLineArgs();
            for (var i = 0; i + 1 < args.Length; i++)
                if (args[i] == "-raidLookOff") look.Add(args[i + 1]);
            var url = Application.absoluteURL ?? "";
            var query = url.IndexOf('?');
            if (query >= 0)
            {
                foreach (var pair in url.Substring(query + 1).Split('&', '#'))
                    if (pair.StartsWith("raidLookOff=", StringComparison.Ordinal))
                        look.Add(Uri.UnescapeDataString(pair.Substring("raidLookOff=".Length)));
            }
            return look;
        }

        private void Add(string list)
        {
            if (string.IsNullOrEmpty(list)) return;
            if (list == "all") list = All;
            foreach (var item in list.Split(','))
                if (item.Trim().Length > 0) off.Add(item.Trim());
        }
    }
}
