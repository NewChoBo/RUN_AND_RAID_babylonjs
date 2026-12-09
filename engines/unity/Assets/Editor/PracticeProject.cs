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

        public static void Prepare()
        {
            foreach (var model in new[] { "Hammer", "Slime" })
            {
                var path = $"Assets/Resources/PracticeModels/{model}.glb";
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
            const string groundPath = "Assets/Resources/PracticeGround.png";
            if (AssetImporter.GetAtPath(groundPath) is TextureImporter ground &&
                (ground.anisoLevel != 8 || ground.wrapMode != TextureWrapMode.Repeat || !ground.sRGBTexture))
            {
                ground.anisoLevel = 8;
                ground.wrapMode = TextureWrapMode.Repeat;
                ground.sRGBTexture = true;
                ground.SaveAndReimport();
            }
            if (!File.Exists(ScenePath))
            {
                Directory.CreateDirectory("Assets/Scenes");
                var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
                new GameObject("Practice host").AddComponent<PracticeStage>();
                if (!EditorSceneManager.SaveScene(scene, ScenePath))
                    throw new InvalidOperationException("Could not save the practice scene.");
            }
            EditorSceneManager.OpenScene(ScenePath);
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
            Verify();
        }

        public static void Verify()
        {
            PracticeContract.Clip[] Clips(string model)
            {
                var asset = AssetDatabase.LoadAssetAtPath<GameObject>($"Assets/Resources/PracticeModels/{model}.glb");
                var clips = new System.Collections.Generic.List<PracticeContract.Clip>();
                foreach (AnimationState state in asset.GetComponentInChildren<Animation>())
                    clips.Add(new PracticeContract.Clip { name = state.name, length = state.length });
                return clips.ToArray();
            }
            var models = new PracticeContract.Models { hero = Clips("Hammer"), slime = Clips("Slime"), heroHeight = 3.4f };
            using var session = new PracticeSessionHost(Resources.Load<TextAsset>("RaidPractice"), models);
            var wait = Stopwatch.StartNew();
            while (!session.PollReady())
            {
                if (wait.Elapsed.TotalSeconds > 10)
                    throw new TimeoutException("TS practice session did not start.");
            }

            var initial = session.Frame(0, 0);
            var start = initial.hud.tick;
            bool jumped = false, playerHit = false, enemyHit = false, layered = false;
            PracticeContract.Frame frame = initial;
            for (int n = 0; n < 150; n++)
            {
                var step = session.Step(new PracticeSessionHost.InputFrame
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
                frame = session.Frame(0.5f, 1f / 60);
                var hero = frame.actors[0];
                if (string.IsNullOrEmpty(hero.body.clip)) throw new InvalidOperationException($"Hero has no clip at tick {step.tick}.");
                layered |= !string.IsNullOrEmpty(hero.legs.clip);
            }

            if (frame.hud.combatants[0].z <= initial.hud.combatants[0].z || !jumped || !playerHit || !enemyHit)
                throw new InvalidOperationException($"Practice QA failed. jump={jumped}, playerHit={playerHit}, enemyHit={enemyHit}");
            UnityEngine.Debug.Log($"Raid Unity practice PASS. rules={session.Rules.rulesVersion} tickRate={session.Rules.tickRate} ticks={frame.hud.tick} " +
                $"heroClips={models.hero.Length} slimeClips={models.slime.Length} layeredLegs={layered} colorSpace={PlayerSettings.colorSpace} " +
                "movement, jump, shared frames and both combat directions verified.");
        }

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
