using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// Draws a shared survival engine frame with Unity objects. Both the native PuerTS host and
    /// the web host feed it the same frame, so this class owns only SDK objects and their lifetime.
    /// </summary>
    internal sealed class PracticeScene : IDisposable
    {
        private readonly PracticeLook look;
        private readonly Shader legacy, ground, overlay;
        private readonly List<UnityEngine.Object> owned = new();
        private readonly Dictionary<int, Bar> bars = new();
        private readonly List<LineRenderer> rings = new();
        private readonly Material overlayMaterial;
        private PracticeTerrain terrain;
        private LineRenderer aimLine;
        private readonly Dictionary<string, LineRenderer> guideLines = new();
        private MeshRenderer tell;
        private Transform[] blobs = Array.Empty<Transform>();
        private Light sun, rim;

        public Camera View { get; }
        public PracticeActor Hero { get; }
        public PracticeActor Slime { get; }
        public PracticeContract.Configuration Rules { get; private set; }

        private sealed class Bar
        {
            public Transform root, fill, barrier;
        }

        public PracticeScene(GameObject host, PracticeLook look)
        {
            this.look = look;
            legacy = Resources.Load<Shader>("PracticeSurface");
            ground = Resources.Load<Shader>("PracticeGround");
            overlay = Resources.Load<Shader>("PracticeOverlay");
            overlayMaterial = Own(new Material(overlay));
            View = host.GetComponent<Camera>();
            if (!View) View = host.AddComponent<Camera>();
            View.clearFlags = CameraClearFlags.SolidColor;
            // Babylon's survival clear colour.
            View.backgroundColor = new Color(0.13f, 0.18f, 0.15f);
            Hero = new PracticeActor("Hammer", look, legacy);
            Slime = new PracticeActor("Slime", look, legacy);
        }

        public PracticeContract.Models Models => new()
        {
            hero = Hero.Clips,
            slime = Slime.Clips,
            heroHeight = Hero.Box.height,
            heroBox = Hero.Box,
            slimeBox = Slime.Box,
        };

        public void Configure(PracticeContract.Configuration rules)
        {
            Rules = rules;
            Hero.SetCarriedBones(rules.heroCarriedBones);
            Hero.Root.transform.localScale = Vector3.one * rules.heroScale;
            Slime.Root.transform.localScale = Vector3.one * rules.slimeScale;
            View.fieldOfView = rules.lens.fov * Mathf.Rad2Deg;
            View.nearClipPlane = rules.lens.near;
            View.farClipPlane = rules.lens.far;
            View.allowMSAA = look.Msaa;
            View.allowHDR = look.Grade;
            QualitySettings.antiAliasing = look.Msaa ? 4 : 0;
            QualitySettings.shadows = look.Shadows ? ShadowQuality.All : ShadowQuality.Disable;
            QualitySettings.shadowResolution = ShadowResolution.VeryHigh;
            QualitySettings.shadowDistance = 40;
            QualitySettings.shadowCascades = 1;
            QualitySettings.pixelLightCount = 2;
            ApplyLighting(rules.lighting);
            var grade = View.GetComponent<PracticeGrade>();
            if (look.Grade && !grade) grade = View.gameObject.AddComponent<PracticeGrade>();
            if (grade) grade.enabled = look.Grade;
            if (look.Grade) grade.Apply(rules.lighting);
            terrain = new PracticeTerrain(rules, look, ground, legacy);

            tell = Annulus("slime tell", 1 - 0.022f / 1.65f, 48);
            aimLine = Line("aim direction", false);
            foreach (var shape in rules.aimPolylines ?? Array.Empty<PracticeContract.Polyline>())
            {
                var line = Line(shape.name, false);
                line.useWorldSpace = false;
                line.alignment = LineAlignment.View;
                line.positionCount = shape.points.Length;
                line.SetPositions(shape.points);
                ColorUtility.TryParseHtmlString(shape.color, out var color);
                line.startColor = line.endColor = color;
                guideLines.Add(shape.id, line);
            }
            if (!look.Shadows)
            {
                var shadow = Own(BlobTexture());
                blobs = new[] { Blob(shadow), Blob(shadow) };
            }
            Debug.Log($"Raid Unity look: off=[{look.Disabled}] colorSpace={QualitySettings.activeColorSpace} msaa={QualitySettings.antiAliasing}");
        }

        private void ApplyLighting(PracticeContract.Lighting lighting)
        {
            var levels = lighting.levels;
            Color Rgb(float[] value, float scale = 1) => new(value[0] * scale, value[1] * scale, value[2] * scale);
            Vector3 Direction(float[] value) => new Vector3(value[0], value[1], value[2]).normalized;
            if (!look.Lights)
            {
                RenderSettings.ambientMode = AmbientMode.Flat;
                RenderSettings.ambientLight = Color.white;
                return;
            }
            var fillDirection = lighting.fill.direction?.Length == 3 ? lighting.fill.direction : new float[] { 0, 1, 0 };
            Shader.SetGlobalVector("_RaidFillSky", Rgb(lighting.fill.color, levels.fillIntensity));
            Shader.SetGlobalVector("_RaidFillGround", Rgb(lighting.fill.ground, levels.fillIntensity));
            Shader.SetGlobalVector("_RaidFillDir", Direction(fillDirection));
            Shader.SetGlobalVector("_RaidSunColor", Rgb(lighting.sun.color, levels.sunIntensity));
            Shader.SetGlobalVector("_RaidSunDir", Direction(lighting.sun.direction));
            Shader.SetGlobalVector("_RaidRimColor", Rgb(lighting.enhanced.rim.color, levels.rimIntensity));
            Shader.SetGlobalVector("_RaidRimDir", Direction(lighting.enhanced.rim.direction));
            Shader.SetGlobalFloat("_RaidShadowKeep", lighting.shadowDarkness);

            // Characters use glTF PBR, which Babylon also lights in linear space with these values.
            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = Rgb(lighting.fill.color, levels.fillIntensity);
            RenderSettings.ambientGroundColor = Rgb(lighting.fill.ground, levels.fillIntensity);
            RenderSettings.ambientEquatorColor = Color.Lerp(RenderSettings.ambientSkyColor, RenderSettings.ambientGroundColor, 0.5f);
            sun = Directional("sun", lighting.sun.direction, Rgb(lighting.sun.color), levels.sunIntensity);
            sun.shadows = look.Shadows ? LightShadows.Soft : LightShadows.None;
            sun.shadowStrength = 1 - lighting.shadowDarkness;
            sun.shadowBias = 0.03f;
            sun.shadowNormalBias = 0.3f;
            rim = Directional("rim", lighting.enhanced.rim.direction, Rgb(lighting.enhanced.rim.color), levels.rimIntensity);
            rim.shadows = LightShadows.None;
            rim.enabled = levels.rimIntensity > 0;
        }

        private Light Directional(string name, float[] direction, Color color, float intensity)
        {
            var light = new GameObject(name).AddComponent<Light>();
            light.type = LightType.Directional;
            light.transform.rotation = Quaternion.LookRotation(new Vector3(direction[0], direction[1], direction[2]));
            light.color = color;
            light.intensity = intensity;
            light.renderMode = LightRenderMode.ForcePixel;
            owned.Add(light.gameObject);
            return light;
        }

        public void Draw(PracticeContract.Frame frame)
        {
            if (Rules == null || frame?.actors == null) return;
            // Camera first: bars face this frame's camera even when only one frame is drawn.
            View.transform.position = frame.camera.eye;
            View.transform.LookAt(frame.camera.look);
            foreach (var actor in frame.actors)
            {
                var model = actor.kind == "hero" ? Hero : actor.kind == "slime" ? Slime : null;
                var tint = actor.hit
                    ? (actor.kind == "hero" ? new Color(1, 0.55f, 0.5f) : new Color(1, 0.65f, 0.4f))
                    : Color.white;
                model?.Draw(actor, tint);
                DrawBar(actor);
                if (actor.slot < blobs.Length)
                {
                    blobs[actor.slot].gameObject.SetActive(actor.visible);
                    blobs[actor.slot].position = new Vector3(actor.position.x, 0.015f, actor.position.z);
                }
            }

            var opacity = frame.tell?.opacity ?? 0;
            tell.gameObject.SetActive(opacity > 0);
            if (opacity > 0)
            {
                tell.transform.position = new Vector3(frame.tell.x, 0.045f, frame.tell.z);
                tell.transform.localScale = Vector3.one * frame.tell.radius;
                tell.sharedMaterial.color = new Color(1, 0.675f, 0.302f, opacity);
            }
            DrawAim(frame.aim);
        }

        private void DrawAim(PracticeContract.Aim aim)
        {
            var visible = aim != null && !string.IsNullOrEmpty(aim.color);
            ColorUtility.TryParseHtmlString(visible ? aim.color : "#ffffff", out var color);
            var count = visible && aim.rings != null ? aim.rings.Length : 0;
            while (rings.Count < count) rings.Add(Line("aim ring", true));
            for (var i = 0; i < rings.Count; i++)
            {
                var line = rings[i];
                line.gameObject.SetActive(i < count);
                if (i >= count) continue;
                var ring = aim.rings[i];
                const int segments = 64;
                line.positionCount = segments;
                for (var s = 0; s < segments; s++)
                {
                    var angle = s * Mathf.PI * 2 / segments;
                    line.SetPosition(s, new Vector3(ring.x + Mathf.Sin(angle) * ring.radius, 0.05f, ring.z + Mathf.Cos(angle) * ring.radius));
                }
                line.startColor = line.endColor = color;
            }
            foreach (var entry in guideLines)
            {
                PracticeContract.LinePose pose = null;
                if (aim?.lines != null)
                    foreach (var candidate in aim.lines)
                        if (candidate.id == entry.Key) { pose = candidate; break; }
                var line = entry.Value;
                line.gameObject.SetActive(pose != null);
                if (pose == null) continue;
                line.transform.SetPositionAndRotation(pose.position, Quaternion.Euler(0, pose.yaw * Mathf.Rad2Deg, 0));
                line.transform.localScale = new Vector3(1, 1, pose.length);
            }
            var path = visible ? aim.line : null;
            aimLine.gameObject.SetActive(path != null && path.distance > 0);
            if (path == null || path.distance <= 0) return;
            aimLine.positionCount = 2;
            aimLine.SetPosition(0, new Vector3(path.x, 0.05f, path.z));
            aimLine.SetPosition(1, new Vector3(path.x + Mathf.Sin(path.yaw) * path.distance, 0.05f, path.z + Mathf.Cos(path.yaw) * path.distance));
            aimLine.startColor = aimLine.endColor = color;
        }

        private void DrawBar(PracticeContract.Actor actor)
        {
            if (!bars.TryGetValue(actor.slot, out var bar))
            {
                bar = new Bar { root = new GameObject("health bar").transform };
                owned.Add(bar.root.gameObject);
                Quad(bar.root, "back", new Color(0.098f, 0.11f, 0.133f, 1), 0);
                bar.fill = Quad(bar.root, "hp", actor.ally ? new Color(0.561f, 0.827f, 0.302f) : new Color(0.929f, 0.392f, 0.302f), 1);
                bar.barrier = Quad(bar.root, "barrier", new Color(0.467f, 0.925f, 0.953f), 2);
                bars[actor.slot] = bar;
            }
            var alive = actor.visible && actor.hp > 0 && actor.max > 0;
            bar.root.gameObject.SetActive(alive);
            if (!alive) return;
            bar.root.position = actor.position + Vector3.up * actor.barHeight;
            bar.root.rotation = View.transform.rotation;
            bar.root.localScale = new Vector3(actor.barWidth, actor.barThickness, 1);
            var inner = 1 - 0.06f;
            var hp = Mathf.Clamp01(actor.hp / actor.max);
            var shield = Mathf.Clamp01(actor.barrier / actor.max);
            Span(bar.fill, -inner / 2, inner * hp);
            Span(bar.barrier, -inner / 2 + inner * hp, inner * shield);
        }

        private static void Span(Transform part, float left, float width)
        {
            part.gameObject.SetActive(width > 0);
            part.localPosition = new Vector3(left + width / 2, 0, part.localPosition.z);
            part.localScale = new Vector3(width, 0.8f, 1);
        }

        private Transform Quad(Transform parent, string name, Color color, int order)
        {
            // Mesh colours skip Unity's sRGB conversion in a linear project.
            if (QualitySettings.activeColorSpace == ColorSpace.Linear) color = color.linear;
            var mesh = Own(new Mesh
            {
                vertices = new[] { new Vector3(-0.5f, -0.5f), new Vector3(-0.5f, 0.5f), new Vector3(0.5f, 0.5f), new Vector3(0.5f, -0.5f) },
                uv = new[] { Vector2.zero, Vector2.up, Vector2.one, Vector2.right },
                colors = new[] { color, color, color, color },
                triangles = new[] { 0, 1, 2, 0, 2, 3 },
            });
            var item = new GameObject(name);
            item.transform.SetParent(parent, false);
            item.transform.localPosition = new Vector3(0, 0, -0.001f * order);
            item.AddComponent<MeshFilter>().sharedMesh = mesh;
            var renderer = item.AddComponent<MeshRenderer>();
            renderer.sharedMaterial = overlayMaterial;
            renderer.sortingOrder = order;
            renderer.shadowCastingMode = ShadowCastingMode.Off;
            return item.transform;
        }

        private LineRenderer Line(string name, bool loop)
        {
            var line = new GameObject(name).AddComponent<LineRenderer>();
            owned.Add(line.gameObject);
            line.sharedMaterial = overlayMaterial;
            line.loop = loop;
            line.widthMultiplier = 0.06f;
            line.useWorldSpace = true;
            line.shadowCastingMode = ShadowCastingMode.Off;
            line.alignment = LineAlignment.TransformZ;
            line.transform.rotation = Quaternion.Euler(90, 0, 0);
            line.gameObject.SetActive(false);
            return line;
        }

        private MeshRenderer Annulus(string name, float inner, int segments)
        {
            var vertices = new Vector3[segments * 2];
            var colors = new Color[vertices.Length];
            var triangles = new int[segments * 6];
            for (var i = 0; i < segments; i++)
            {
                var angle = i * Mathf.PI * 2 / segments;
                var direction = new Vector3(Mathf.Sin(angle), 0, Mathf.Cos(angle));
                vertices[2 * i] = direction * inner;
                vertices[2 * i + 1] = direction * (2 - inner);
                colors[2 * i] = colors[2 * i + 1] = Color.white;
                int next = (i + 1) % segments, t = i * 6;
                triangles[t] = 2 * i;
                triangles[t + 1] = 2 * i + 1;
                triangles[t + 2] = 2 * next;
                triangles[t + 3] = 2 * next;
                triangles[t + 4] = 2 * i + 1;
                triangles[t + 5] = 2 * next + 1;
            }
            var mesh = Own(new Mesh { name = name, vertices = vertices, colors = colors, triangles = triangles });
            var item = new GameObject(name);
            owned.Add(item);
            item.AddComponent<MeshFilter>().sharedMesh = mesh;
            var renderer = item.AddComponent<MeshRenderer>();
            renderer.sharedMaterial = Own(new Material(overlay));
            renderer.shadowCastingMode = ShadowCastingMode.Off;
            item.SetActive(false);
            return renderer;
        }

        private Transform Blob(Texture2D texture)
        {
            var parent = new GameObject("contact shadow").transform;
            owned.Add(parent.gameObject);
            var disc = Quad(parent, "disc", new Color(0.082f, 0.125f, 0.086f, 0.55f), 0);
            disc.GetComponent<MeshRenderer>().sharedMaterial = Own(new Material(overlay) { mainTexture = texture });
            disc.localRotation = Quaternion.Euler(90, 0, 0);
            disc.localScale = Vector3.one * 1.12f;
            return parent;
        }

        private static Texture2D BlobTexture()
        {
            const int size = 32;
            var texture = new Texture2D(size, size, TextureFormat.RGBA32, false) { wrapMode = TextureWrapMode.Clamp };
            for (var y = 0; y < size; y++)
            for (var x = 0; x < size; x++)
            {
                var distance = new Vector2(x - 15.5f, y - 15.5f).magnitude;
                texture.SetPixel(x, y, new Color(1, 1, 1, Mathf.Clamp01((16 - distance) / 13)));
            }
            texture.Apply();
            return texture;
        }

        private T Own<T>(T item) where T : UnityEngine.Object
        {
            owned.Add(item);
            return item;
        }

        public void Dispose()
        {
            terrain?.Dispose();
            Hero.Dispose();
            Slime.Dispose();
            foreach (var item in owned) if (item) UnityEngine.Object.Destroy(item);
        }
    }
}
