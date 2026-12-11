using System;
using System.Collections.Generic;
using UnityEngine;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// The images the contract's inks name by pattern, baked as the engine core bakes them:
    /// packages/engine-core/src/runtime/light-mask.ts, brush-mask.ts, barrier-mask.ts and the
    /// health meter of bar-painter.ts. The arithmetic is ported line for line so every driver shows
    /// the same shapes. Masks are white, with how much shows in alpha.
    /// </summary>
    internal static class StageMasks
    {
        private static readonly Dictionary<string, Texture2D> baked = new();

        public static float RoughnessLevel(float roughness) =>
            float.IsNaN(roughness) || float.IsInfinity(roughness) ? 0 : Mathf.Round(4 * Mathf.Clamp01(roughness)) / 4;

        /// <summary>A light pattern of an ink at a roughness, or null for a pattern this build does not know.</summary>
        public static Texture2D Light(string pattern, float roughness)
        {
            var level = RoughnessLevel(roughness);
            var key = "light/" + pattern + "/" + level;
            if (baked.TryGetValue(key, out var made)) return made;
            if (!Known(pattern)) return null;
            var size = pattern is "fire-rim" or "frost" or "burst" or "void" ? 256 : pattern == "status-spread" ? 128 : 64;
            var pixels = new Color32[size * size];
            for (var y = 0; y < size; y++)
            {
                var v = (y + 0.5) * 2 / size - 1;
                for (var x = 0; x < size; x++)
                {
                    var u = (x + 0.5) * 2 / size - 1;
                    pixels[y * size + x] = White(LightAlpha(pattern, u, v, level));
                }
            }
            return baked[key] = Texture(key, size, size, pixels, TextureWrapMode.Clamp, TextureWrapMode.Clamp);
        }

        private static bool Known(string pattern) => pattern is "halo" or "glint" or "haze" or "mist" or "status-spread"
            or "fire-rim" or "frost" or "burst" or "void" or "gloom" or "flame";

        private static double LightAlpha(string shape, double u, double v, double roughness)
        {
            var radiusSquared = u * u + v * v;
            if (radiusSquared >= 1 && shape != "flame") return 0;
            double texture = 1;
            if (roughness > 0 && radiusSquared > 0)
            {
                var radius = Math.Sqrt(radiusSquared);
                var angle = Math.Atan2(v, u);
                var fringe = 0.2 * Math.Sin(17 * angle) + 0.12 * Math.Cos(29 * angle + radius * 36);
                var warp = 1 + roughness * radius * fringe;
                u *= warp;
                v *= warp;
                var flecks = (1 + Math.Sin(74 * u + Math.Cos(53 * v)) * Math.Cos(68 * v - 13 * u)) / 2;
                texture -= 0.9 * roughness * radius * flecks;
            }
            var r2 = u * u + v * v;
            var edge = Math.Max(0, 1 - r2);
            switch (shape)
            {
                case "glint":
                {
                    var rays = Math.Exp(-125 * u * u) + Math.Exp(-240 * v * v);
                    return texture * edge * edge * Math.Min(1, rays + 0.18 * Math.Pow(edge, 3));
                }
                case "haze":
                {
                    var bend = u - 0.24 * Math.Sin(4 * v + 0.6);
                    return texture * edge * edge * Math.Exp(-3 * bend * bend) * (0.8 + 0.2 * Math.Sin(8 * u - 3 * v));
                }
                case "mist":
                {
                    var curl = u + 0.34 * Math.Sin(4.5 * v);
                    var wisps = 0.69 + 0.19 * Math.Sin(9 * curl + 4 * v) + 0.12 * Math.Cos(13 * v);
                    return texture * edge * edge * Math.Exp(-1.8 * curl * curl) * wisps;
                }
                case "status-spread":
                {
                    var radius = Math.Sqrt(r2);
                    var angle = Math.Atan2(v, u);
                    var length = 0.81 + 0.13 * Math.Sin(7 * angle + 1.2);
                    var ray = 0.5 + 0.5 * Math.Cos(14 * angle + 0.75 * Math.Sin(5 * angle) - radius);
                    var falloff = Math.Max(0, 1 - radius / length);
                    return texture * Math.Min(1, 0.27 * Math.Pow(edge, 5) + Math.Pow(ray, 3 + 8 * radius) * Math.Pow(falloff, 1.25));
                }
                case "fire-rim":
                {
                    var radius = Math.Sqrt(r2);
                    var angle = Math.Atan2(v, u);
                    var flame = 0.5 + 0.5 * Math.Sin(21 * angle + 0.9 * Math.Sin(9 * angle) - 19 * radius);
                    var bed = Math.Exp(-70 * Math.Pow(radius - 0.9, 2));
                    var tongues = Math.Pow(flame, 2.3) * Math.Exp(-37 * Math.Pow(radius - 0.86 - flame * 0.08, 2));
                    var floor = 0.2 + 0.22 * flame * (0.4 + 0.6 * radius);
                    var rim = Math.Min(1, (1 - radius) * 14);
                    return texture * Math.Min(1, 0.6 * bed + 0.7 * tongues + floor) * rim;
                }
                case "frost":
                {
                    var radius = Math.Sqrt(r2);
                    var angle = Math.Atan2(v, u);
                    var spoke = 0.5 + 0.5 * Math.Cos(23 * angle + 1.3 * Math.Sin(7 * angle) + 2.2 * Math.Sin(11 * radius));
                    var reach = 0.92 + 0.06 * Math.Sin(9 * angle + 0.6);
                    var shard = Math.Pow(spoke, 2.2) * Math.Min(1, Math.Max(0, (reach - radius) * 14)) * (0.2 + 0.8 * radius);
                    var sheet = 0.3 * Math.Min(1, (0.99 - radius) * 25);
                    return texture * Math.Min(1, Math.Max(0, sheet) + 0.85 * shard);
                }
                case "burst":
                {
                    var radius = Math.Sqrt(r2);
                    var angle = Math.Atan2(v, u);
                    var ray = 0.5 + 0.5 * Math.Cos(13 * angle + 1.7 * Math.Sin(5 * angle) + 4 * radius);
                    var rays = 1 - (0.25 + 0.55 * radius) * (1 - Math.Pow(ray, 1.5));
                    var rim = Math.Min(1, (1 - radius) * 7);
                    return texture * Math.Min(1, (0.42 + 0.3 * radius) * rays + 0.4 * Math.Pow(edge, 3)) * rim;
                }
                case "void":
                {
                    var radius = Math.Sqrt(r2);
                    var angle = Math.Atan2(v, u);
                    var arm = 0.5 + 0.5 * Math.Cos(3 * angle + 7 * radius);
                    var rim = Math.Min(1, (1 - radius) * 9);
                    return texture * 0.97 * (1 - 0.45 * radius * (1 - arm)) * rim;
                }
                case "gloom":
                {
                    var radius = Math.Sqrt(r2);
                    var angle = Math.Atan2(v, u);
                    var lobes = 0.82 + 0.18 * Math.Cos(3 * angle + 4 * radius);
                    return texture * 0.92 * Math.Pow(edge, 1.3) * lobes;
                }
                case "flame":
                {
                    var height = (v + 1) / 2;
                    var width = Math.Pow(Math.Sin(Math.PI * height), 0.47) * (1 - 0.78 * height);
                    var bend = height * (0.23 * Math.Sin(7 * height) + 0.16 * Math.Sin(14 * height));
                    var offset = width > 0 ? (u - bend) / width : 2;
                    var heat = Math.Max(0, 1 - offset * offset);
                    return Math.Max(0, texture) * 0.86 * heat * Math.Min(1, Math.Min(height * 14, (1 - height) * 7));
                }
                default:
                    return texture * Math.Pow(edge, 3);
            }
        }

        private static double Grain(double a, double b)
        {
            var value = Math.Sin(a * 127.1 + b * 311.7) * 43758.5453;
            return value - Math.Floor(value);
        }

        private static double Drift(double position, int cycles, double row)
        {
            var whole = Math.Floor(position);
            var t = position - whole;
            var ease = t * t * (3 - 2 * t);
            var from = Grain(((whole % cycles) + cycles) % cycles, row);
            var to = Grain((((whole + 1) % cycles) + cycles) % cycles, row);
            return from + (to - from) * ease;
        }

        /// <summary>A dry brush dragged along U, for brushed rings and trails. U repeats; V runs across.</summary>
        public static Texture2D Brush(float roughness)
        {
            var level = RoughnessLevel(roughness);
            var key = "brush/" + level;
            if (baked.TryGetValue(key, out var made)) return made;
            const int width = 256, height = 64;
            var pixels = new Color32[width * height];
            for (var y = 0; y < height; y++)
            {
                var across = (y + 0.5) / height;
                var coarse = Math.Floor(across * 9);
                var weight = 0.55 * Grain(coarse, 7) + 0.45 * Grain(y, 3);
                var cycles = 3 + (int)Math.Floor(4 * Grain(coarse, 11));
                var shift = 8 * Grain(y, 5);
                var side = Math.Min(across, 1 - across);
                for (var x = 0; x < width; x++)
                {
                    var along = (double)x / width;
                    var lift = Drift(along * cycles + shift, cycles, coarse);
                    var fine = Drift(along * 24 + shift, 24, y);
                    var pressure = 0.6 * lift + 0.25 * weight + 0.15 * fine;
                    var printed = Math.Min(1, Math.Max(0, (pressure - 0.6 * level + 0.12) / 0.14));
                    var reach = 0.04 + level * (0.1 + 0.16 * Drift(along * 11 + 3, 11, 97));
                    var edge = Math.Min(1, side / reach);
                    var body = 1 - level * 0.45 * (1 - weight);
                    pixels[y * width + x] = White(body * (1 - level + level * printed) * edge);
                }
            }
            return baked[key] = Texture(key, width, height, pixels, TextureWrapMode.Repeat, TextureWrapMode.Clamp);
        }

        private static double Seam(double u, double v, int columns, int rows, double wander)
        {
            var x = u * columns;
            var y = v * rows;
            double nearest = double.PositiveInfinity, second = double.PositiveInfinity;
            for (var dy = -1; dy <= 1; dy++)
            for (var dx = -1; dx <= 1; dx++)
            {
                var cellX = Math.Floor(x) + dx;
                var cellY = Math.Floor(y) + dy;
                var wrapped = ((cellX % columns) + columns) % columns;
                // JavaScript's % keeps the sign of the dividend, as C#'s does.
                var px = cellX + 0.5 + (cellY % 2 != 0 ? 0.5 : 0) + wander * (Grain(wrapped, cellY) - 0.5);
                var py = cellY + 0.5 + wander * (Grain(wrapped + 17, cellY + 5) - 0.5);
                var distance = Math.Sqrt((x - px) * (x - px) + (y - py) * (y - py));
                if (distance < nearest)
                {
                    second = nearest;
                    nearest = distance;
                }
                else if (distance < second) second = distance;
            }
            return second - nearest;
        }

        /// <summary>The skin of a shell: U once around it, V from its foot to its crown.</summary>
        public static Texture2D Barrier(string surface)
        {
            var key = "barrier/" + surface;
            if (baked.TryGetValue(key, out var made)) return made;
            const int width = 256, height = 128;
            var pixels = new Color32[width * height];
            for (var y = 0; y < height; y++)
            {
                var v = (y + 0.5) / height;
                var poles = Math.Min(1, Math.Min(6 * v, 6 * (1 - v)));
                for (var x = 0; x < width; x++)
                {
                    var u = (x + 0.5) / width;
                    double alpha;
                    if (surface == "facets")
                    {
                        var edge = Seam(u, v, 10, 6, 0);
                        alpha = Math.Pow(Math.Max(0, 1 - edge / 0.07), 2) + 0.07;
                    }
                    else if (surface == "ripple")
                    {
                        var wave = Math.Sin(2 * Math.PI * (7 * v + 0.12 * Math.Sin(2 * Math.PI * 3 * u)));
                        alpha = 0.08 + 0.5 * Math.Pow(Math.Max(0, wave), 3);
                    }
                    else
                    {
                        var edge = Seam(u, v, 7, 4, 0.9);
                        var broken = 0.5 + 0.5 * Math.Sin(2 * Math.PI * (9 * u + 5 * v));
                        alpha = Math.Pow(Math.Max(0, 1 - edge / 0.045), 2) * (0.45 + 0.55 * broken);
                    }
                    pixels[y * width + x] = White(Math.Min(1, alpha) * poles);
                }
            }
            return baked[key] = Texture(key, width, height, pixels, TextureWrapMode.Repeat, TextureWrapMode.Clamp);
        }

        /// <summary>A soft round shadow for an actor's feet when the sun casts none.</summary>
        public static Texture2D Soft()
        {
            const string key = "soft";
            if (baked.TryGetValue(key, out var made)) return made;
            const int size = 32;
            var pixels = new Color32[size * size];
            for (var y = 0; y < size; y++)
            for (var x = 0; x < size; x++)
            {
                var distance = Math.Sqrt((x - 15.5) * (x - 15.5) + (y - 15.5) * (y - 15.5));
                pixels[y * size + x] = White(Math.Min(1, Math.Max(0, (16 - distance) / 13)));
            }
            return baked[key] = Texture(key, size, size, pixels, TextureWrapMode.Clamp, TextureWrapMode.Clamp);
        }

        /// <summary>A trail's colour ramp, `width` RGBA pixels across the strip.</summary>
        public static Texture2D Ramp(string key, int width, int[] rgba)
        {
            key = "ramp/" + key;
            if (baked.TryGetValue(key, out var made)) return made;
            width = Math.Max(1, Math.Min(width, rgba.Length / 4));
            var pixels = new Color32[width];
            for (var x = 0; x < width; x++)
                pixels[x] = new Color32((byte)rgba[4 * x], (byte)rgba[4 * x + 1], (byte)rgba[4 * x + 2], (byte)rgba[4 * x + 3]);
            // The ramp holds sRGB colours, as a canvas would.
            var texture = new Texture2D(width, 1, TextureFormat.RGBA32, false, false)
            {
                name = key,
                wrapMode = TextureWrapMode.Clamp,
                filterMode = FilterMode.Bilinear,
            };
            texture.SetPixels32(pixels);
            texture.Apply(false, true);
            return baked[key] = texture;
        }

        private static Color32 White(double alpha) => new(255, 255, 255, (byte)Math.Round(255 * Math.Min(1, Math.Max(0, alpha))));

        private static Texture2D Texture(string name, int width, int height, Color32[] pixels, TextureWrapMode u, TextureWrapMode v)
        {
            // Alpha masks hold amounts, not colours: no sRGB decoding.
            var texture = new Texture2D(width, height, TextureFormat.RGBA32, true, true)
            {
                name = name,
                wrapModeU = u,
                wrapModeV = v,
                filterMode = FilterMode.Trilinear,
                anisoLevel = 4,
            };
            texture.SetPixels32(pixels);
            texture.Apply(true, true);
            return texture;
        }

        /// <summary>
        /// Paints a health bar into 256 by 32 pixels as bar-painter.ts paints its canvas, top row
        /// first in the canvas and bottom row first in the texture.
        /// </summary>
        public sealed class Meter
        {
            public const int Width = 256, Height = 32;
            private const int Pad = 2;
            private readonly Color32[] pixels = new Color32[Width * Height];
            private string painted;
            public Texture2D Texture { get; }

            public Meter()
            {
                Texture = new Texture2D(Width, Height, TextureFormat.RGBA32, false, false)
                {
                    name = "bar",
                    wrapMode = TextureWrapMode.Clamp,
                    filterMode = FilterMode.Bilinear,
                };
            }

            public void Paint(StageContract.Bar bar)
            {
                var key = $"{bar.ally}/{bar.hp}/{bar.max}/{bar.barrier}/{bar.segment}/{bar.trail}/{bar.top}/{string.Join(",", bar.bottom ?? Array.Empty<string>())}";
                if (key == painted) return;
                painted = key;
                var max = bar.max > 0 ? bar.max : 1;
                const int inner = Width - 2 * Pad, fillHeight = Height - 2 * Pad;
                var hpWidth = (int)Math.Round(inner * bar.hp / max);
                Fill(0, 0, Width, Height, "#191c22", 1);
                Fill(Pad, Pad, inner, fillHeight, "#363e46", 1);
                Fill(Pad, Pad, hpWidth, fillHeight, bar.ally ? "#8fd34d" : "#ed644d", 1);
                if (bar.barrier > 0)
                {
                    var filled = (int)Math.Round(inner * (bar.hp + bar.barrier) / max);
                    Fill(Pad + hpWidth, Pad, Math.Max(1, filled - hpWidth), fillHeight, "#77ecf3", 1);
                }
                if (bar.trail > bar.hp)
                {
                    var from = (int)Math.Round(inner * Math.Min(max, bar.hp + bar.barrier) / max);
                    var to = (int)Math.Round(inner * Math.Min(max, bar.trail + bar.barrier) / max);
                    if (to > from) Fill(Pad + from, Pad, to - from, fillHeight, "#f4f7f8", 1);
                }
                if (bar.segment > 0)
                    for (var hp = bar.segment; hp < max; hp += bar.segment)
                        Fill(Pad + (int)Math.Round(inner * hp / max), Pad, 2, fillHeight, "#12171b", 0.78f);
                var bottom = bar.bottom ?? Array.Empty<string>();
                for (var row = 0; row < bottom.Length; row++) Fill(0, Height - (row + 1) * Pad, Width, Pad, bottom[row], 1);
                if (!string.IsNullOrEmpty(bar.top)) Fill(0, 0, Width, Pad, bar.top, 1);
                Texture.SetPixels32(pixels);
                Texture.Apply(false, false);
            }

            /// <summary>A canvas fillRect: `top` counts down from the top edge.</summary>
            private void Fill(int left, int top, int width, int height, string hex, float alpha)
            {
                ColorUtility.TryParseHtmlString(hex, out var color);
                Color32 paint = color;
                for (var y = Math.Max(0, top); y < Math.Min(Height, top + height); y++)
                {
                    var row = (Height - 1 - y) * Width;
                    for (var x = Math.Max(0, left); x < Math.Min(Width, left + width); x++)
                        pixels[row + x] = alpha >= 1 ? paint : Color32.Lerp(pixels[row + x], paint, alpha);
                }
            }

            public void Dispose() => Wire.Release(Texture);
        }
    }
}
