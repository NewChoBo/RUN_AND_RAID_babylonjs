using System;
using System.Runtime.InteropServices;
using UnityEngine;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// Unity draws stage frames requested by the shared app. Standalone diagnostics use
    /// the fixture instead of starting a browser UI.
    /// </summary>
    public sealed class PracticeStage : MonoBehaviour
    {
        private PracticeFixture fixture;
        private PracticeScene scene;
        private bool external, focused = true;
        private string failure, capturePath;
        private int captureTicks;
#if UNITY_STANDALONE_WIN && !UNITY_EDITOR
        private PracticeDesktopHost desktop;
#endif

#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] private static extern int RaidHostAttached();
        [DllImport("__Internal")] private static extern void RaidHostStarted();
        [DllImport("__Internal")] private static extern void RaidHostModels(string json);
        [DllImport("__Internal")] private static extern void RaidHostFailed(string message);
#else
        private static int RaidHostAttached() => 0;
        private static void RaidHostStarted() { }
        private static void RaidHostModels(string json) { }
        private static void RaidHostFailed(string message) { }
#endif

        private void Awake()
        {
            // Focus events can arrive before Start; a capture run must never pause on them.
            ReadCaptureArguments();
            if (capturePath != null) Application.runInBackground = true;
        }

        private void Start()
        {
            try
            {
#if UNITY_STANDALONE_WIN && !UNITY_EDITOR
                if (capturePath == null && !Application.isBatchMode)
                {
                    external = true;
                    Application.runInBackground = true;
                    desktop = PracticeDesktopHost.Open();
                    return;
                }
#endif
                external = RaidHostAttached() != 0;
                if (external)
                {
#if UNITY_WEBGL && !UNITY_EDITOR
                    // The page keeps keyboard focus, shortcuts and the HUD.
                    WebGLInput.captureAllKeyboardInput = false;
#endif
                    RaidHostStarted();
                    return;
                }
                scene = new PracticeScene(gameObject, PracticeLook.Read());
                fixture = new PracticeFixture(scene, capturePath, captureTicks);
                fixture.FocusChanged(focused);
            }
            catch (Exception error) { Fail(error); }
        }

        /// <summary>Build the stage from the shared configuration and report the models.</summary>
        public void Configure(string json)
        {
            try
            {
                var rules = JsonUtility.FromJson<PracticeContract.Configuration>(json);
                CloseScene();
                scene = new PracticeScene(gameObject, PracticeLook.Read(rules.look));
                scene.Configure(rules);
                var models = JsonUtility.ToJson(scene.Models);
#if UNITY_STANDALONE_WIN && !UNITY_EDITOR
                if (desktop != null)
                {
                    desktop.Post("models", models);
                    return;
                }
#endif
                RaidHostModels(models);
            }
            catch (Exception error) { Fail(error); }
        }

        /// <summary>Draw one frame computed by the page.</summary>
        public void ApplyFrame(string json)
        {
            if (failure != null || scene == null) return;
            try { scene.Draw(JsonUtility.FromJson<PracticeContract.Frame>(json)); }
            catch (Exception error) { Fail(error); }
        }

        internal void CloseScene()
        {
            scene?.Dispose();
            scene = null;
            failure = null;
        }

        private void ReadCaptureArguments()
        {
            var args = Environment.GetCommandLineArgs();
            for (var i = 0; i + 1 < args.Length; i++)
            {
                if (args[i] == "-raidCapture") capturePath = args[i + 1];
                if (args[i] == "-raidCaptureTicks") int.TryParse(args[i + 1], out captureTicks);
            }
        }

        private void Update()
        {
#if UNITY_STANDALONE_WIN && !UNITY_EDITOR
            if (desktop != null)
            {
                try { desktop.Poll(this); }
                catch (Exception error)
                {
                    desktop.Dispose();
                    desktop = null;
                    Fail(error);
                }
                return;
            }
#endif
            if (fixture == null || failure != null) return;
            try { fixture.Update(); }
            catch (Exception error) { Fail(error); }
        }

        private void OnApplicationFocus(bool active)
        {
            focused = active;
            fixture?.FocusChanged(active);
        }

        private void OnGUI()
        {
            if (failure != null) GUI.Box(new Rect(12, 12, Screen.width - 24, 60), failure);
            else fixture?.DrawHud();
        }

        private void Fail(Exception error)
        {
            failure = error.Message;
            Debug.LogException(error);
#if UNITY_STANDALONE_WIN && !UNITY_EDITOR
            if (desktop != null)
            {
                desktop.Post("failed", error.Message);
                return;
            }
#endif
            if (external) RaidHostFailed(error.ToString());
        }

        private void OnDestroy()
        {
#if UNITY_STANDALONE_WIN && !UNITY_EDITOR
            desktop?.Dispose();
#endif
            fixture?.Dispose();
            scene?.Dispose();
        }
    }
}
