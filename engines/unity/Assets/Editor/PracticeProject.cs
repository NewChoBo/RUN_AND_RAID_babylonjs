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

        public static void Prepare()
        {
            // Every model the stage can name by its asset, imported with legacy clips for pose layers.
            var models = Directory.GetFiles("Assets/Resources/StageModels", "*.glb");
            if (models.Length == 0) throw new InvalidOperationException("No stage models. Run setup.ps1.");
            foreach (var file in models)
            {
                var path = file.Replace('\\', '/');
                var importer = AssetImporter.GetAtPath(path);
                if (!importer) throw new InvalidOperationException($"Missing model importer for {path}");
                var settings = new SerializedObject(importer);
                var animation = settings.FindProperty("importSettings.animationMethod");
                if (animation == null) throw new InvalidOperationException($"Missing animation settings for {path}");
                if (animation.intValue != (int)GLTFast.AnimationMethod.Legacy)
                {
                    animation.intValue = (int)GLTFast.AnimationMethod.Legacy;
                    settings.ApplyModifiedPropertiesWithoutUndo();
                    importer.SaveAndReimport();
                }
                var asset = AssetDatabase.LoadAssetAtPath<GameObject>(path);
                if (!asset || !asset.GetComponentInChildren<Animation>())
                    throw new InvalidOperationException($"Model did not import with animations: {path}");
            }
            // Babylon's PBR characters and Three's renderer both light in linear space.
            if (PlayerSettings.colorSpace != ColorSpace.Linear) PlayerSettings.colorSpace = ColorSpace.Linear;
            foreach (var file in Directory.GetFiles("Assets/Resources/StageTextures", "*.png"))
            {
                if (AssetImporter.GetAtPath(file.Replace('\\', '/')) is not TextureImporter texture ||
                    (texture.anisoLevel == 8 && texture.wrapMode == TextureWrapMode.Repeat && texture.sRGBTexture)) continue;
                texture.anisoLevel = 8;
                texture.wrapMode = TextureWrapMode.Repeat;
                texture.sRGBTexture = true;
                texture.SaveAndReimport();
            }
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
                stage = new UnityStage(host, new StageContract.Options { grading = "medium" });
                var report = stage.Load(JsonUtility.FromJson<StageContract.Stage>(script.Stage));
                var models = new System.Collections.Generic.Dictionary<string, StageContract.ModelReport>();
                foreach (var model in report.models) models[model.id] = model;
                foreach (var id in new[] { "hero", "slime" })
                    if (!models.TryGetValue(id, out var model) || model.clips.Length == 0)
                        throw new InvalidOperationException($"Stage model {id} did not load with clips.");
                script.Start(report);

                var initial = script.ReadHud();
                var start = initial.tick;
                bool jumped = false, playerHit = false, enemyHit = false, layered = false;
                var kinds = new System.Collections.Generic.HashSet<string>();
                var draws = 0;
                var shown = 0;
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

                var conformance = script.ConformanceScene(0.3f);
                scene = new UnityStage(host, new StageContract.Options { grading = "medium" });
                scene.Load(JsonUtility.FromJson<StageContract.Stage>(conformance.stage));
                scene.Present(JsonUtility.FromJson<StageContract.Frame>(conformance.frame));
                var missing = new System.Collections.Generic.List<string>();
                foreach (var kind in DrawKinds)
                    if (!scene.Counts.TryGetValue(kind, out var count) || count == 0) missing.Add(kind);
                if (missing.Count > 0 || scene.Shown != 1)
                    throw new InvalidOperationException($"Conformance QA failed. missing=[{string.Join(",", missing)}] nodes={scene.Shown}");

                var practiceKinds = new System.Collections.Generic.List<string>(kinds);
                practiceKinds.Sort(StringComparer.Ordinal);
                UnityEngine.Debug.Log($"Raid Unity practice PASS. rules={script.RulesVersion} tickRate={script.TickRate} ticks={hud.tick} " +
                    $"heroClips={models["hero"].clips.Length} slimeClips={models["slime"].clips.Length} layeredLegs={layered} " +
                    $"frames={stage.Frames} nodes={shown} draws={draws} kinds=[{string.Join(",", practiceKinds)}] " +
                    $"conformance={DrawKinds.Length}/{DrawKinds.Length} colorSpace={PlayerSettings.colorSpace} " +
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
