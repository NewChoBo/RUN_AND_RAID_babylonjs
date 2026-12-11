using System;
using System.Collections.Generic;
using UnityEngine;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// Look features that can be switched off one at a time to measure their effect. Native:
    /// -raidLookOff ground,shadows. Web: ?raidLookOff=ground,shadows on the page URL, which the host
    /// also passes on in `Options.debug`.
    /// </summary>
    public sealed class StageLook
    {
        public const string All = "ground,lights,shadows,grade,blend,msaa";
        private readonly HashSet<string> off = new(StringComparer.OrdinalIgnoreCase);

        /// <summary>The ground's texture under its vertex colours.</summary>
        public bool Ground => !off.Contains("ground");
        /// <summary>Sun, rim and hemispheric fill from the stage's lighting.</summary>
        public bool Lights => !off.Contains("lights");
        public bool Shadows => !off.Contains("shadows");
        /// <summary>Exposure, contrast, saturation and vignette from the stage's levels.</summary>
        public bool Grade => !off.Contains("grade");
        /// <summary>Pose layers on bone masks. Off samples each node's top layer on the whole body.</summary>
        public bool Blend => !off.Contains("blend");
        public bool Msaa => !off.Contains("msaa");

        public string Disabled => string.Join(",", off);

        public static StageLook Read(string debug = null)
        {
            var look = new StageLook();
            look.Add(debug);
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
