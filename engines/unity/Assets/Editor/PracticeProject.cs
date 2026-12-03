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
            using var session = new PracticeSessionHost(Resources.Load<TextAsset>("RaidPractice"));
            var wait = Stopwatch.StartNew();
            while (!session.PollReady())
            {
                if (wait.Elapsed.TotalSeconds > 10)
                    throw new TimeoutException("TS practice session did not start.");
            }

            var initial = session.Read();
            var frame = initial;
            bool jumped = false, playerHit = false, enemyHit = false;
            for (int n = 0; n < 150; n++)
            {
                frame = session.Step(new PracticeSessionHost.InputFrame
                {
                    forward = n < 4 ? 1 : 0,
                    jump = n == 4,
                    skill = n == 65 ? "q" : "",
                });
                if (frame.tick != initial.tick + n + 1)
                    throw new InvalidOperationException("Host did not advance one TypeScript tick.");
                jumped |= frame.height > 0;
                playerHit |= frame.playerTookHit;
                enemyHit |= frame.enemyTookHit;
            }

            if (frame.runners[0].z <= initial.runners[0].z || !jumped || !playerHit || !enemyHit)
                throw new InvalidOperationException($"Practice QA failed. jump={jumped}, playerHit={playerHit}, enemyHit={enemyHit}");
            UnityEngine.Debug.Log($"Raid Unity practice PASS. rules={session.Rules.rulesVersion} tickRate={session.Rules.tickRate} ticks={frame.tick} movement, jump and both combat directions verified.");
        }

        public static void BuildWindows()
        {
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
            if (!File.Exists("Assets/Gen/Plugins/puerts_il2cpp/Puerts_il2cpp.cpp"))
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
