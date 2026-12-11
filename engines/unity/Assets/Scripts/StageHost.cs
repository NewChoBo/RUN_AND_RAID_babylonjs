using System;
using System.Runtime.InteropServices;
using UnityEngine;
using W = RunAndRaid.UnityHost.StageContract;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// Receives the engine contract's messages and answers them. The page sends them with
    /// SendMessage, the desktop window through <see cref="StageDesktopHost"/>; without either, the
    /// editor and standalone builds run the practice session themselves with <see cref="PracticeFixture"/>.
    /// </summary>
    public sealed class StageHost : MonoBehaviour
    {
        private UnityStage stage;
        private PracticeFixture fixture;
        private W.Options options;
        private bool external, focused = true;
        private string failure, capturePath;
        private int captureTicks;
#if UNITY_STANDALONE_WIN && !UNITY_EDITOR
        private StageDesktopHost desktop;
#endif

#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] private static extern int RaidHostAttached();
        [DllImport("__Internal")] private static extern void RaidHostHello(string json);
        [DllImport("__Internal")] private static extern void RaidHostReport(string json);
        [DllImport("__Internal")] private static extern void RaidHostPoses(string json);
        [DllImport("__Internal")] private static extern void RaidHostFailed(string message);
#else
        private static int RaidHostAttached() => 0;
        private static void RaidHostHello(string json) { }
        private static void RaidHostReport(string json) { }
        private static void RaidHostPoses(string json) { }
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
                    desktop = StageDesktopHost.Open();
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
                    Answer("hello", JsonUtility.ToJson(UnityStage.Hello()));
                    return;
                }
                fixture = new PracticeFixture(gameObject, capturePath, captureTicks);
                fixture.FocusChanged(focused);
            }
            catch (Exception error) { Fail(error); }
        }

        /// <summary>A new session: close the last stage and say what this build draws.</summary>
        internal void Open()
        {
            CloseStage();
            Answer("hello", JsonUtility.ToJson(UnityStage.Hello()));
        }

        /// <summary>The `Options` message. It applies to the open stage and to the next one.</summary>
        public void SetStageOptions(string json)
        {
            try
            {
                options = JsonUtility.FromJson<W.Options>(json);
                stage?.SetOptions(options);
            }
            catch (Exception error) { Fail(error); }
        }

        /// <summary>The `Stage` message: build it and answer with its `Report`.</summary>
        public void LoadStage(string json)
        {
            try
            {
                CloseStage();
                stage = new UnityStage(gameObject, options);
                Answer("report", JsonUtility.ToJson(stage.Load(JsonUtility.FromJson<W.Stage>(json))));
            }
            catch (Exception error) { Fail(error); }
        }

        /// <summary>The `Models` message: load them into the stage and answer with their `Report`.</summary>
        public void PrepareModels(string json)
        {
            try
            {
                if (stage == null) throw new InvalidOperationException("Models arrived before their stage.");
                Answer("report", JsonUtility.ToJson(stage.Prepare(JsonUtility.FromJson<W.Models>(json))));
            }
            catch (Exception error) { Fail(error); }
        }

        /// <summary>The `Warm` message: make ready what the match draws and answer with an empty `Report`.</summary>
        public void WarmStage(string json)
        {
            try
            {
                if (stage == null) throw new InvalidOperationException("Warm arrived before its stage.");
                Answer("report", JsonUtility.ToJson(stage.Warm(JsonUtility.FromJson<W.Warm>(json))));
            }
            catch (Exception error) { Fail(error); }
        }

        /// <summary>The `Frame` message: draw it, and answer with `Poses` when it asked for bones.</summary>
        public void PresentFrame(string json)
        {
            if (failure != null || stage == null) return;
            try
            {
                var frame = JsonUtility.FromJson<W.Frame>(json);
                stage.Present(frame);
                if (frame.bones != null && frame.bones.Length > 0) Answer("poses", JsonUtility.ToJson(stage.Poses));
            }
            catch (Exception error) { Fail(error); }
        }

        public void CloseStage()
        {
            stage?.Dispose();
            stage = null;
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

        private void Answer(string kind, string json)
        {
#if UNITY_STANDALONE_WIN && !UNITY_EDITOR
            if (desktop != null)
            {
                desktop.Post(kind, json);
                return;
            }
#endif
            if (kind == "hello") RaidHostHello(json);
            else if (kind == "poses") RaidHostPoses(json);
            else RaidHostReport(json);
        }

        private void Fail(Exception error)
        {
            failure = error.Message;
            Debug.LogException(error);
#if UNITY_STANDALONE_WIN && !UNITY_EDITOR
            if (desktop != null)
            {
                desktop.Post("failed", error.ToString());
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
            stage?.Dispose();
        }
    }
}
