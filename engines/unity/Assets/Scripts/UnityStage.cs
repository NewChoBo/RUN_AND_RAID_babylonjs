using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using W = RunAndRaid.UnityHost.StageContract;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// The engine contract's stage in Unity: it loads a `Stage`, prepares `Models` and what a match
    /// draws (`Warm`), draws each `Frame` with the host's camera and tells where the bones the frame
    /// asked for stood. It reads no game rules; every host, the page, the desktop window and the
    /// editor's own session, feeds it the same messages.
    /// </summary>
    public sealed class UnityStage : IDisposable
    {
        /// <summary>The look features the stage applies from `Options`.</summary>
        public static readonly string[] Features =
            { "shadows", "postProcessing", "antialiasing", "grading", "rimLight", "characterFinish" };

        /// <summary>Shadow distance for `near` and `wide` sun shadows, in metres from the camera.</summary>
        private const float NearShadows = 40, WideShadows = 90;

        private readonly GameObject host;
        private readonly Transform root;
        private readonly Shader lit, body;
        private readonly Dictionary<string, StageModel> models = new();
        private readonly Dictionary<int, (StageModel model, StageNode node)> nodes = new();
        private readonly HashSet<int> seen = new();
        private readonly List<int> gone = new();
        private readonly List<UnityEngine.Object> owned = new();
        private readonly StageImages images = new();
        private W.Options options;
        private StageLook look;
        private W.Stage stage;
        private StageStatics statics;
        private StageDraws draws;
        private Light sun, rim;

        public Camera View { get; }
        /// <summary>Draws in the last frame by kind, and the nodes it showed, for checks.</summary>
        public IReadOnlyDictionary<string, int> Counts => draws?.Counts ?? new Dictionary<string, int>();
        public int Shown { get; private set; }
        public int Frames { get; private set; }
        /// <summary>The images inks can name, for checks.</summary>
        public int Images => images.Count;
        /// <summary>
        /// Whether a prepared model has its asset, the parts its aims bound and whether its finish
        /// found the material its metal mask names, for checks.
        /// </summary>
        public (bool loaded, int aims, bool masked) Model(string id) =>
            models.TryGetValue(id, out var model)
                ? (!model.StandIn, model.Aims, model.Finish?.Masks ?? false)
                : (false, 0, false);
        /// <summary>The poses of the bones the last frame asked for.</summary>
        public W.Poses Poses { get; private set; } = new() { bones = Array.Empty<W.BonePose>() };

        /// <summary>The options a host without settings draws with: the medium preset.</summary>
        public static W.Options DefaultOptions() => new()
        {
            shadows = "near",
            postProcessing = true,
            antialiasing = true,
            grading = "medium",
            rimLight = true,
            surfaceRelief = "medium",
            characterFinish = "medium",
            metals = "polished",
            pixelRatio = 1,
            api = "auto",
            debug = "",
        };

        public UnityStage(GameObject host, W.Options options)
        {
            this.host = host;
            this.options = options ?? DefaultOptions();
            look = StageLook.Read(this.options.debug);
            lit = Resources.Load<Shader>("StageLit");
            body = Resources.Load<Shader>("StageBody");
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
                finishes = StageFinish.Keys,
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
            Lens(next.lens);
            images.Load(next.textures);
            draws = new StageDraws(root, id => nodes.TryGetValue(id, out var entry) ? entry.node : null, SunShadows, images);
            Light(next.environment);
            statics = new StageStatics(next, root, lit, look);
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
                        model = new StageModel(spec, root, look, lit, body, StageFinish.For(spec));
                        model.Finish?.SetStrength(Strength(options.characterFinish));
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

        /// <summary>
        /// Make ready what a match draws: the images its inks name and the light masks they bake.
        /// The answer is a report of no models.
        /// </summary>
        public W.Report Warm(W.Warm warm)
        {
            if (stage == null) throw new InvalidOperationException("Load a stage before warming it.");
            images.Load(warm?.textures);
            foreach (var light in warm?.lights ?? Array.Empty<W.WarmLight>()) StageMasks.Light(light.pattern, light.roughness);
            return new W.Report { models = Array.Empty<W.ModelReport>() };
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
                entry.node.Aim(node.aims);
                entry.node.Look(node);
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
            Poses = new W.Poses { bones = PosesOf(frame.bones) };
            Frames++;
        }

        /// <summary>Where the bones a frame asked for stand now. One not shown is left out.</summary>
        private W.BonePose[] PosesOf(W.BoneRef[] asked)
        {
            if (asked == null || asked.Length == 0) return Array.Empty<W.BonePose>();
            var poses = new List<W.BonePose>(asked.Length);
            foreach (var bone in asked)
            {
                if (!nodes.TryGetValue(bone.node, out var entry) || !entry.node.Shown) continue;
                var part = entry.node.Part(bone.bone);
                if (!part) continue;
                // The bone's origin and where a step along each axis of its contract space leads.
                poses.Add(new W.BonePose
                {
                    node = bone.node,
                    bone = bone.bone,
                    origin = Wire.Vec3(part.position),
                    x = Wire.Vec3(part.TransformVector(Wire.BoneSpace(Vector3.right))),
                    y = Wire.Vec3(part.TransformVector(Wire.BoneSpace(Vector3.up))),
                    z = Wire.Vec3(part.TransformVector(Wire.BoneSpace(Vector3.forward))),
                });
            }
            return poses.ToArray();
        }

        public void SetOptions(W.Options next)
        {
            if (next == null) return;
            var finish = options.characterFinish;
            options = next;
            var changed = StageLook.Read(next.debug);
            if (changed.Disabled != look.Disabled)
            {
                look = changed;
                Debug.Log($"Raid Unity look: off=[{look.Disabled}]. It applies from the next stage.");
            }
            if (stage == null) return;
            Antialiasing();
            Light(stage.environment);
            if (finish != next.characterFinish)
                foreach (var model in models.Values) model.Finish?.SetStrength(Strength(next.characterFinish));
        }

        /// <summary>How far a graphics strength moves a look from plain (0) to full (1).</summary>
        private static float Strength(string strength) => strength switch
        {
            "off" => 0,
            "weak" => 0.3f,
            "strong" => 1,
            _ => 0.65f,
        };

        private bool SunShadows => look.Shadows && stage != null && stage.environment.shadow.enabled && options.shadows != "off";

        private void Lens(W.Lens lens)
        {
            View.fieldOfView = lens.fov * Mathf.Rad2Deg;
            View.nearClipPlane = lens.near;
            View.farClipPlane = lens.far;
            Antialiasing();
        }

        private void Antialiasing()
        {
            var msaa = look.Msaa && options.antialiasing;
            View.allowMSAA = msaa;
            View.allowHDR = look.Grade;
            QualitySettings.antiAliasing = msaa ? 4 : 0;
        }

        private static W.LightLevels Levels(W.LightLevelSet set, string grading) => grading switch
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
            var shadows = SunShadows;
            if (draws != null) draws.Shadows = shadows;
            QualitySettings.shadows = shadows ? ShadowQuality.All : ShadowQuality.Disable;
            QualitySettings.shadowResolution = ShadowResolution.VeryHigh;
            QualitySettings.shadowDistance = options.shadows == "wide" ? WideShadows : NearShadows;
            QualitySettings.shadowCascades = 1;
            QualitySettings.pixelLightCount = 2;
            var lighting = environment.lighting;
            var levels = Levels(lighting.levels, options.grading);
            // Rim light, bloom and vignette follow the grade, but a feature the player turned on
            // still shows without one (battle-lighting.ts).
            var accents = Levels(lighting.levels, options.grading == "off" ? "weak" : options.grading);
            var grade = View.GetComponent<StageGrade>();
            if (look.Grade && !grade) grade = View.gameObject.AddComponent<StageGrade>();
            if (grade) grade.enabled = look.Grade;
            if (look.Grade) grade.Grade(levels, accents, lighting.vignette, lighting.bloom, options.postProcessing);
            var rimIntensity = options.rimLight ? accents.rimIntensity : 0;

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
            Shader.SetGlobalVector("_RaidRimColor", Wire.Rgb(lighting.rim.color, rimIntensity));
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
            rim = Directional(rim, "rim", lighting.rim.direction, Wire.Rgb(lighting.rim.color), rimIntensity);
            rim.shadows = LightShadows.None;
            rim.enabled = rimIntensity > 0;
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
