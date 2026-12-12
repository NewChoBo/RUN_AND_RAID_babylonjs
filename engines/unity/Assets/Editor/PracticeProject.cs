using System;
using System.Diagnostics;
using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using RunAndRaid.UnityHost;

namespace RunAndRaid.UnityEditorHost
{
    public static class PracticeProject
    {
        private const string ScenePath = "Assets/Scenes/Practice.unity";
        private const string HostName = "Stage host";

        private const string AssetFolder = "Assets/Resources/StageAssets";

        public static void Prepare()
        {
            // Every model a stage can name by its address, imported with legacy clips for pose layers.
            if (!Directory.Exists(AssetFolder)) throw new InvalidOperationException("No stage assets. Run setup.ps1.");
            var models = Directory.GetFiles(AssetFolder, "*.glb", SearchOption.AllDirectories);
            if (models.Length == 0) throw new InvalidOperationException("No stage models. Run setup.ps1.");
            AssetDatabase.StartAssetEditing();
            try
            {
                foreach (var file in models)
                {
                    var path = file.Replace('\\', '/');
                    var importer = AssetImporter.GetAtPath(path);
                    if (!importer) throw new InvalidOperationException($"Missing model importer for {path}");
                    var settings = new SerializedObject(importer);
                    var animation = settings.FindProperty("importSettings.animationMethod");
                    if (animation == null) throw new InvalidOperationException($"Missing animation settings for {path}");
                    if (animation.intValue == (int)GLTFast.AnimationMethod.Legacy) continue;
                    animation.intValue = (int)GLTFast.AnimationMethod.Legacy;
                    settings.ApplyModifiedPropertiesWithoutUndo();
                    importer.SaveAndReimport();
                }
                // Ground textures, ink images and metal masks are kept as stored: inks read their
                // brightness, masks their channels, and grounds turn them into shown colours.
                foreach (var file in Directory.GetFiles(AssetFolder, "*.*", SearchOption.AllDirectories))
                {
                    if (file.EndsWith(".meta", StringComparison.Ordinal) || file.EndsWith(".glb", StringComparison.Ordinal)) continue;
                    if (AssetImporter.GetAtPath(file.Replace('\\', '/')) is not TextureImporter image ||
                        (image.anisoLevel == 8 && image.wrapMode == TextureWrapMode.Repeat && !image.sRGBTexture && !image.alphaIsTransparency)) continue;
                    image.anisoLevel = 8;
                    image.wrapMode = TextureWrapMode.Repeat;
                    image.sRGBTexture = false;
                    image.alphaIsTransparency = false;
                    image.SaveAndReimport();
                }
            }
            finally { AssetDatabase.StopAssetEditing(); }
            foreach (var file in models)
                if (!AssetDatabase.LoadAssetAtPath<GameObject>(file.Replace('\\', '/')))
                    throw new InvalidOperationException($"Model did not import: {file}");
            // Babylon's PBR characters and Three's renderer both light in linear space.
            if (PlayerSettings.colorSpace != ColorSpace.Linear) PlayerSettings.colorSpace = ColorSpace.Linear;
            KeepStageVariants();
            KeepMaskVariants(models);
            if (!File.Exists(ScenePath))
            {
                Directory.CreateDirectory("Assets/Scenes");
                var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
                new GameObject(HostName).AddComponent<StageHost>();
                if (!EditorSceneManager.SaveScene(scene, ScenePath))
                    throw new InvalidOperationException("Could not save the practice scene.");
            }
            var opened = EditorSceneManager.OpenScene(ScenePath);
            // The page sends its messages to this object by name.
            var host = UnityEngine.Object.FindAnyObjectByType<StageHost>();
            if (!host) throw new InvalidOperationException("The practice scene has no StageHost.");
            if (host.name != HostName)
            {
                host.name = HostName;
                EditorSceneManager.SaveScene(opened);
            }
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
            Verify();
        }

        /// <summary>
        /// Players drop the shader variants no scene of the build uses: fog follows the stage's
        /// environment and instanced statics are made at run time, so both are kept.
        /// </summary>
        private static void KeepStageVariants()
        {
            var graphics = new SerializedObject(UnityEngine.Rendering.GraphicsSettings.GetGraphicsSettings());
            void Set(string name, int value)
            {
                var property = graphics.FindProperty(name) ?? throw new InvalidOperationException($"Missing graphics setting {name}");
                if (property.propertyType == SerializedPropertyType.Boolean) property.boolValue = value != 0;
                else property.intValue = value;
            }
            Set("m_FogStripping", 1);  // Custom: keep the modes below.
            Set("m_FogKeepLinear", 1);
            Set("m_InstancingStripping", 2);  // Keep all.
            if (graphics.ApplyModifiedPropertiesWithoutUndo()) AssetDatabase.SaveAssets();
        }

        private const string VariantFolder = "Assets/Resources/StageVariants";
        /// <summary>The keyword the stage's hero finish turns on (HeroFinish.MaskKeyword).</summary>
        private const string MaskKeyword = "_METALLICGLOSSMAP";

        /// <summary>
        /// Players drop shader variants no built material uses. The hero finish turns the metal
        /// mask on at run time, so a material per glTF surface kind keeps that variant built.
        /// </summary>
        private static void KeepMaskVariants(string[] models)
        {
            if (AssetDatabase.IsValidFolder(VariantFolder)) AssetDatabase.DeleteAsset(VariantFolder);
            AssetDatabase.CreateFolder("Assets/Resources", "StageVariants");
            var kinds = new System.Collections.Generic.HashSet<string>();
            foreach (var file in models)
                foreach (var asset in AssetDatabase.LoadAllAssetsAtPath(file.Replace('\\', '/')))
                {
                    if (asset is not Material own || !own.shader || !own.HasProperty("roughnessFactor") ||
                        own.IsKeywordEnabled(MaskKeyword)) continue;
                    var held = new Material(own);
                    held.EnableKeyword(MaskKeyword);
                    var keywords = held.shaderKeywords;
                    Array.Sort(keywords, StringComparer.Ordinal);
                    if (!kinds.Add(held.shader.name + "|" + string.Join(" ", keywords)))
                    {
                        UnityEngine.Object.DestroyImmediate(held);
                        continue;
                    }
                    held.name = "variant-" + kinds.Count;
                    AssetDatabase.CreateAsset(held, $"{VariantFolder}/{held.name}.mat");
                }
            AssetDatabase.SaveAssets();
            UnityEngine.Debug.Log($"Raid Unity kept {kinds.Count} metal mask variants.");
        }

        /// <summary>
        /// Run the TS practice in PuerTS and draw its contract frames with the stage the page drives:
        /// movement, a jump and both hit directions, every frame presented without an exception,
        /// then the conformance scene, which must make a draw of every kind.
        /// </summary>
        public static void Verify()
        {
            using var script = new PracticeScript(Resources.Load<TextAsset>("RaidPractice"));
            script.WaitReady(10);
            var host = new GameObject("Stage check");
            UnityStage stage = null, scene = null;
            try
            {
                stage = new UnityStage(host, UnityStage.DefaultOptions());
                var report = stage.Load(JsonUtility.FromJson<StageContract.Stage>(script.Stage));
                var models = new System.Collections.Generic.Dictionary<string, StageContract.ModelReport>();
                foreach (var model in report.models) models[model.id] = model;
                foreach (var id in new[] { "hero", "slime" })
                    if (!models.TryGetValue(id, out var model) || model.clips.Length == 0)
                        throw new InvalidOperationException($"Stage model {id} did not load with clips.");
                var heroEdges = models["hero"].edges ?? Array.Empty<StageContract.BoneEdge>();
                if (!Array.Exists(heroEdges, edge => edge.bone == "wp_bn"))
                    throw new InvalidOperationException("The hero's weapon edge was not measured.");
                stage.Warm(JsonUtility.FromJson<StageContract.Warm>(script.Warm));
                if (stage.Images == 0) throw new InvalidOperationException("Warming the stage loaded no effect images.");
                script.Start(report);

                var initial = script.ReadHud();
                var start = initial.tick;
                bool jumped = false, playerHit = false, enemyHit = false, layered = false;
                var kinds = new System.Collections.Generic.HashSet<string>();
                var draws = 0;
                var shown = 0;
                var posed = 0;
                for (int n = 0; n < 150; n++)
                {
                    var step = script.Step(new PracticeScript.InputFrame
                    {
                        forward = n < 4 ? 1 : 0,
                        jump = n == 4,
                        skill = n == 65 ? "q" : "",
                    });
                    if (step.tick != start + n + 1)
                        throw new InvalidOperationException("Host did not advance one TypeScript tick.");
                    jumped |= step.height > 0;
                    playerHit |= step.player;
                    enemyHit |= step.enemy;
                    var frame = script.Frame(0.5f, 1f / 60);
                    stage.Present(frame);
                    // The page's stage driver hears these poses the same way.
                    script.Poses(stage.Poses);
                    posed = Math.Max(posed, stage.Poses.bones.Length);
                    var hero = Array.Find(frame.nodes, node => node.model == "hero");
                    if (!hero.posed || hero.pose.Length == 0) throw new InvalidOperationException($"Hero has no pose at tick {step.tick}.");
                    layered |= Array.Exists(hero.pose, layer => !string.IsNullOrEmpty(layer.mask));
                    shown = Math.Max(shown, stage.Shown);
                    foreach (var (kind, count) in stage.Counts)
                    {
                        kinds.Add(kind);
                        draws += count;
                    }
                }
                var hud = script.ReadHud();
                if (hud.combatants[0].z <= initial.combatants[0].z || !jumped || !playerHit || !enemyHit)
                    throw new InvalidOperationException($"Practice QA failed. jump={jumped}, playerHit={playerHit}, enemyHit={enemyHit}");
                if (stage.Frames != 150 || shown < 2 || draws == 0)
                    throw new InvalidOperationException($"Stage QA failed. frames={stage.Frames}, nodes={shown}, draws={draws}");
                if (posed == 0 || !kinds.Contains("trails"))
                    throw new InvalidOperationException($"Weapon trail QA failed. poses={posed} trails={kinds.Contains("trails")}");

                // Every hero the practice can pick, with the turrets heroes deploy.
                var heroes = script.HeroModels();
                var heroReport = stage.Prepare(heroes);
                var reported = new System.Collections.Generic.Dictionary<string, StageContract.ModelReport>();
                foreach (var model in heroReport.models) reported[model.id] = model;
                var problems = new System.Collections.Generic.List<string>();
                var aimed = 0;
                var metalMasks = 0;
                foreach (var spec in heroes.models)
                {
                    var (loaded, aims, masked) = stage.Model(spec.id);
                    if (masked) metalMasks++;
                    else if (spec.finishParameters?.Contains("\"mask\":{") == true) problems.Add(spec.id + ":mask");
                    if (!loaded || !reported.TryGetValue(spec.id, out var model)) problems.Add(spec.id + ":missing");
                    else
                    {
                        var asksClips = spec.everyTake || (spec.takes?.Length ?? 0) > 0;
                        if (asksClips && model.clips.Length == 0) problems.Add(spec.id + ":clips");
                        if ((model.edges?.Length ?? 0) != (spec.edges?.Length ?? 0)) problems.Add(spec.id + ":edges");
                    }
                    if (aims != (spec.aims?.Length ?? 0)) problems.Add($"{spec.id}:aims {aims}/{spec.aims?.Length ?? 0}");
                    aimed += aims;
                }
                if (problems.Count > 0)
                    throw new InvalidOperationException($"Hero model QA failed: {string.Join(", ", problems)}");

                var conformance = script.ConformanceScene(0.3f);
                scene = new UnityStage(host, UnityStage.DefaultOptions());
                scene.Load(JsonUtility.FromJson<StageContract.Stage>(conformance.stage));
                scene.Present(JsonUtility.FromJson<StageContract.Frame>(conformance.frame));
                var missing = new System.Collections.Generic.List<string>();
                foreach (var kind in DrawKinds)
                    if (!scene.Counts.TryGetValue(kind, out var count) || count == 0) missing.Add(kind);
                if (missing.Count > 0 || scene.Shown != 1)
                    throw new InvalidOperationException($"Conformance QA failed. missing=[{string.Join(",", missing)}] nodes={scene.Shown}");

                // Every mode's stage loads with each model it names and draws its first frame.
                var modes = new System.Collections.Generic.List<string>();
                foreach (var mode in script.Modes(30))
                {
                    scene.Dispose();
                    scene = new UnityStage(host, UnityStage.DefaultOptions());
                    var spec = JsonUtility.FromJson<StageContract.Stage>(mode.stage);
                    var answered = scene.Load(spec);
                    var standIns = new System.Collections.Generic.List<string>();
                    foreach (var model in spec.models ?? Array.Empty<StageContract.Model>())
                        if (!scene.Model(model.id).loaded) standIns.Add(model.id);
                    if (standIns.Count > 0)
                        throw new InvalidOperationException($"Mode {mode.mode} has no file for [{string.Join(",", standIns)}].");
                    scene.Present(script.ModeFrame(mode.mode, answered));
                    var modeDraws = 0;
                    foreach (var count in scene.Counts.Values) modeDraws += count;
                    if (scene.Frames != 1 || scene.Shown == 0)
                        throw new InvalidOperationException($"Mode {mode.mode} drew no nodes. frames={scene.Frames}");
                    modes.Add($"{mode.mode}:models={spec.models?.Length ?? 0},nodes={scene.Shown},draws={modeDraws},instanced={scene.Instanced}");
                }

                var practiceKinds = new System.Collections.Generic.List<string>(kinds);
                practiceKinds.Sort(StringComparer.Ordinal);
                UnityEngine.Debug.Log($"Raid Unity practice PASS. rules={script.RulesVersion} tickRate={script.TickRate} ticks={hud.tick} " +
                    $"heroClips={models["hero"].clips.Length} slimeClips={models["slime"].clips.Length} layeredLegs={layered} " +
                    $"frames={stage.Frames} nodes={shown} draws={draws} kinds=[{string.Join(",", practiceKinds)}] " +
                    $"images={stage.Images} poses={posed} heroModels={heroes.models.Length} aims={aimed} metalMasks={metalMasks} " +
                    $"conformance={DrawKinds.Length}/{DrawKinds.Length} colorSpace={PlayerSettings.colorSpace} " +
                    $"assets={StageAssets.Files().Length} modes=[{string.Join("; ", modes)}] " +
                    "contract frames, movement, jump and both combat directions verified.");
            }
            finally
            {
                scene?.Dispose();
                stage?.Dispose();
                UnityEngine.Object.DestroyImmediate(host);
            }
        }

        private static readonly string[] DrawKinds =
        {
            "rings", "discs", "sectors", "polylines", "shapes", "sprites", "beams", "bars", "blobs", "veils", "trails", "labels",
        };

        public static void BuildWindows()
        {
            if (AssetImporter.GetAtPath("Assets/Plugins/x86_64/RaidWebView.dll") is not PluginImporter host)
                throw new InvalidOperationException("Build RaidWebView with windows-ui/build.ps1 first.");
            host.SetCompatibleWithAnyPlatform(false);
            host.SetCompatibleWithEditor(false);
            host.SetCompatibleWithPlatform(BuildTarget.StandaloneWindows64, true);
            host.SaveAndReimport();
            PlayerSettings.SetScriptingBackend(NamedBuildTarget.Standalone, ScriptingImplementation.Mono2x);
            Build(BuildTarget.StandaloneWindows64, "Builds/Windows/RaidPractice.exe");
        }

        public static void BuildWeb()
        {
            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Disabled;
            Build(BuildTarget.WebGL, "Builds/Web");
        }

        private static void Build(BuildTarget target, string output)
        {
            // Generate the native bridge from the installed PuerTS package on every player build.
            Puerts.Editor.Generator.UnityMenu.GenMinimumWrappersAndBridge();
            Directory.CreateDirectory("Builds");
            var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions
            {
                scenes = new[] { ScenePath },
                target = target,
                locationPathName = output,
            });
            if (result.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
                throw new InvalidOperationException($"Build failed: {result.summary.result}");
        }
    }
}
