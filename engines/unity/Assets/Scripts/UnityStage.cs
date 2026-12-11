using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using W = RunAndRaid.UnityHost.StageContract;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// The engine contract's stage in Unity: it loads a `Stage`, prepares `Models`, and draws each
    /// `Frame` with the host's camera. It reads no game rules; every host, the page, the desktop
    /// window and the editor's own session, feeds it the same messages.
    /// </summary>
    public sealed class UnityStage : IDisposable
    {
        /// <summary>The look features the stage applies from `Options`.</summary>
        public static readonly string[] Features = { "grading" };

        private readonly GameObject host;
        private readonly Transform root;
        private readonly Shader lit;
        private readonly Dictionary<string, StageModel> models = new();
        private readonly Dictionary<int, (StageModel model, StageNode node)> nodes = new();
        private readonly HashSet<int> seen = new();
        private readonly List<int> gone = new();
        private readonly List<UnityEngine.Object> owned = new();
        private W.Options options;
        private StageLook look;
        private W.Stage stage;
        private StageStatics statics;
        private StageDraws draws;
        private Light sun, rim;
        private bool shadows;

        public Camera View { get; }
        /// <summary>Draws in the last frame by kind, and the nodes it showed, for checks.</summary>
        public IReadOnlyDictionary<string, int> Counts => draws?.Counts ?? new Dictionary<string, int>();
        public int Shown { get; private set; }
        public int Frames { get; private set; }

        public UnityStage(GameObject host, W.Options options)
        {
            this.host = host;
            this.options = options ?? new W.Options { grading = "medium" };
            look = StageLook.Read(this.options.debug);
            lit = Resources.Load<Shader>("StageLit");
            View = host.GetComponent<Camera>();
            if (!View) View = host.AddComponent<Camera>();
            View.clearFlags = CameraClearFlags.SolidColor;
            root = new GameObject("stage").transform;
            root.SetPositionAndRotation(Vector3.zero, Quaternion.identity);
        }

        /// <summary>What this build can draw, for the host's first message.</summary>
        public static W.Hello Hello()
        {
            var assets = new List<string>();
            foreach (var model in Resources.LoadAll<GameObject>("StageModels")) assets.Add(model.name);
            return new W.Hello
            {
                version = W.Version,
                finishes = Array.Empty<string>(),
                assets = assets.ToArray(),
                poseLayers = true,
                features = Features,
                apis = Array.Empty<string>(),
            };
        }

        public W.Report Load(W.Stage next)
        {
            if (next == null) throw new ArgumentNullException(nameof(next));
            if (next.version != W.Version)
                throw new InvalidOperationException($"Stage contract {next.version} is not {W.Version}.");
            Clear();
            stage = next;
            shadows = look.Shadows && next.environment.shadow.enabled;
            Lens(next.lens);
            Light(next.environment);
            statics = new StageStatics(next, root, lit, look);
            draws = new StageDraws(root, id => nodes.TryGetValue(id, out var entry) ? entry.node : null, shadows);
            return Prepare(new W.Models { models = next.models });
        }

        public W.Report Prepare(W.Models asked)
        {
            if (stage == null) throw new InvalidOperationException("Load a stage before its models.");
            var reports = new List<W.ModelReport>();
            foreach (var spec in asked?.models ?? Array.Empty<W.Model>())
            {
                try
                {
                    var key = JsonUtility.ToJson(spec);
                    if (!models.TryGetValue(spec.id, out var model) || model.Key != key)
                    {
                        if (model != null) Forget(model);
                        model = new StageModel(spec, root, look, lit);
                        models[spec.id] = model;
                        if (model.StandIn) Debug.LogWarning($"Raid Unity stage has no asset '{spec.asset}' for model {spec.id}; it shows a stand-in.");
                    }
                    reports.Add(model.Report);
                }
                catch (Exception error)
                {
                    // A model that cannot load is left out of the report; nodes naming it are not drawn.
                    Debug.LogException(error);
                }
            }
            return new W.Report { models = reports.ToArray() };
        }

        /// <summary>Give back the copies of a model that is replaced.</summary>
        private void Forget(StageModel model)
        {
            gone.Clear();
            foreach (var (id, entry) in nodes) if (entry.model == model) gone.Add(id);
            foreach (var id in gone) nodes.Remove(id);
            models.Remove(model.Id);
            model.Dispose();
        }

        public void Present(W.Frame frame)
        {
            if (stage == null || frame == null) return;
            View.transform.position = Wire.Point(frame.camera.eye);
            View.transform.LookAt(Wire.Point(frame.camera.look));
            Fog(frame);
            statics.Place(frame.statics);

            seen.Clear();
            Shown = 0;
            foreach (var node in frame.nodes ?? Array.Empty<W.Node>())
            {
                if (!models.TryGetValue(node.model ?? "", out var model)) continue;
                if (nodes.TryGetValue(node.id, out var entry) && entry.model != model)
                {
                    entry.model.Give(entry.node);
                    nodes.Remove(node.id);
                }
                if (!nodes.TryGetValue(node.id, out entry)) nodes[node.id] = entry = (model, model.Take());
                seen.Add(node.id);
                entry.node.Show(node.visible);
                if (!node.visible) continue;
                Shown++;
                entry.node.Place(node);
                if (node.posed) entry.node.Pose(node.pose);
                entry.node.Look(node.tint, node.opacity, node.flashColor, node.flashAmount);
            }
            gone.Clear();
            foreach (var id in nodes.Keys) if (!seen.Contains(id)) gone.Add(id);
            foreach (var id in gone)
            {
                var (model, node) = nodes[id];
                model.Give(node);
                nodes.Remove(id);
            }

            draws.Begin(View);
            draws.Draw(frame);
            draws.Finish();
            Frames++;
        }

        public void SetOptions(W.Options next)
        {
            if (next == null) return;
            var grading = options.grading;
            options = next;
            var changed = StageLook.Read(next.debug);
            if (changed.Disabled != look.Disabled)
            {
                look = changed;
                Debug.Log($"Raid Unity look: off=[{look.Disabled}]. It applies from the next stage.");
            }
            if (stage != null && grading != next.grading) Light(stage.environment);
        }

        private void Lens(W.Lens lens)
        {
            View.fieldOfView = lens.fov * Mathf.Rad2Deg;
            View.nearClipPlane = lens.near;
            View.farClipPlane = lens.far;
            View.allowMSAA = look.Msaa;
            View.allowHDR = look.Grade;
            QualitySettings.antiAliasing = look.Msaa ? 4 : 0;
        }

        private W.LightLevels Levels(W.LightLevelSet set) => options.grading switch
        {
            "off" => set.off,
            "weak" => set.weak,
            "strong" => set.strong,
            _ => set.medium,
        };

        /// <summary>Sky colour, sun and rim from the environment, at the strength the options pick.</summary>
        private void Light(W.Environment environment)
        {
            View.backgroundColor = Wire.Hex(environment.background);
            QualitySettings.shadows = shadows ? ShadowQuality.All : ShadowQuality.Disable;
            QualitySettings.shadowResolution = ShadowResolution.VeryHigh;
            QualitySettings.shadowDistance = 40;
            QualitySettings.shadowCascades = 1;
            QualitySettings.pixelLightCount = 2;
            var lighting = environment.lighting;
            var levels = Levels(lighting.levels);
            var grade = View.GetComponent<StageGrade>();
            if (look.Grade && !grade) grade = View.gameObject.AddComponent<StageGrade>();
            if (grade) grade.enabled = look.Grade;
            if (look.Grade) grade.Grade(levels, lighting.vignette);

            if (!look.Lights)
            {
                RenderSettings.ambientMode = AmbientMode.Flat;
                RenderSettings.ambientLight = Color.white;
                Shader.SetGlobalVector("_RaidFillSky", Color.white);
                Shader.SetGlobalVector("_RaidFillGround", Color.white);
                Shader.SetGlobalVector("_RaidSunColor", Color.black);
                Shader.SetGlobalVector("_RaidRimColor", Color.black);
                if (sun) sun.enabled = false;
                if (rim) rim.enabled = false;
                return;
            }
            var darkness = environment.shadow.enabled ? environment.shadow.darkness : 1;
            Shader.SetGlobalVector("_RaidFillSky", Wire.Rgb(lighting.fill.color, levels.fillIntensity));
            Shader.SetGlobalVector("_RaidFillGround", Wire.Rgb(lighting.fill.ground, levels.fillIntensity));
            Shader.SetGlobalVector("_RaidFillDir", Wire.Direction(lighting.fill.direction, Vector3.up));
            Shader.SetGlobalVector("_RaidSunColor", Wire.Rgb(lighting.sun.color, levels.sunIntensity));
            Shader.SetGlobalVector("_RaidSunDir", Wire.Direction(lighting.sun.direction, Vector3.down));
            Shader.SetGlobalVector("_RaidRimColor", Wire.Rgb(lighting.rim.color, levels.rimIntensity));
            Shader.SetGlobalVector("_RaidRimDir", Wire.Direction(lighting.rim.direction, Vector3.forward));
            Shader.SetGlobalFloat("_RaidShadowKeep", darkness);

            // Imported glTF materials take Unity's own lights, set to the same values.
            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = Wire.Rgb(lighting.fill.color, levels.fillIntensity);
            RenderSettings.ambientGroundColor = Wire.Rgb(lighting.fill.ground, levels.fillIntensity);
            RenderSettings.ambientEquatorColor = Color.Lerp(RenderSettings.ambientSkyColor, RenderSettings.ambientGroundColor, 0.5f);
            sun = Directional(sun, "sun", lighting.sun.direction, Wire.Rgb(lighting.sun.color), levels.sunIntensity);
            sun.shadows = shadows ? LightShadows.Soft : LightShadows.None;
            sun.shadowStrength = 1 - darkness;
            sun.shadowBias = 0.03f;
            sun.shadowNormalBias = 0.3f;
            sun.enabled = true;
            rim = Directional(rim, "rim", lighting.rim.direction, Wire.Rgb(lighting.rim.color), levels.rimIntensity);
            rim.shadows = LightShadows.None;
            rim.enabled = levels.rimIntensity > 0;
        }

        private Light Directional(Light light, string name, float[] direction, Color color, float intensity)
        {
            if (!light)
            {
                light = new GameObject(name).AddComponent<Light>();
                light.transform.SetParent(root, false);
                light.type = LightType.Directional;
                light.renderMode = LightRenderMode.ForcePixel;
                owned.Add(light.gameObject);
            }
            light.transform.rotation = Quaternion.LookRotation(Wire.Direction(direction, Vector3.down));
            light.color = color;
            light.intensity = intensity;
            return light;
        }

        /// <summary>The environment's fog, at the distances a frame moves it to.</summary>
        private void Fog(W.Frame frame)
        {
            var fog = stage.environment.fog;
            RenderSettings.fog = fog.enabled;
            if (!fog.enabled) return;
            RenderSettings.fogMode = FogMode.Linear;
            RenderSettings.fogColor = Wire.Rgb(fog.color);
            RenderSettings.fogStartDistance = frame.fogged ? frame.fogStart : fog.start;
            RenderSettings.fogEndDistance = frame.fogged ? frame.fogEnd : fog.end;
        }

        private void Clear()
        {
            draws?.Dispose();
            draws = null;
            statics?.Dispose();
            statics = null;
            foreach (var model in models.Values) model.Dispose();
            models.Clear();
            nodes.Clear();
            stage = null;
            Frames = 0;
        }

        public void Dispose()
        {
            Clear();
            foreach (var item in owned) Wire.Release(item);
            owned.Clear();
            RenderSettings.fog = false;
            if (root) Wire.Release(root.gameObject);
            if (View && View.TryGetComponent<StageGrade>(out var grade)) Wire.Release(grade);
        }
    }
}
