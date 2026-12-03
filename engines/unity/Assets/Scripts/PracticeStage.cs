using System;
using System.Runtime.InteropServices;
using UnityEngine;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// Two hosts share one scene. Native and standalone web builds run the TS session through
    /// PuerTS and read their own input. Inside the web app, the page owns the session, input and
    /// HUD, and sends a shared engine frame per rendered frame.
    /// </summary>
    public sealed class PracticeStage : MonoBehaviour
    {
        private static readonly string[] SkillNames = { "Slam", "Leap", "Spin", "Throw" };
        private readonly PracticeSessionHost.InputFrame input = new() { auto = true };
        private PracticeSessionHost session;
        private PracticeContract.Frame frame;
        private PracticeScene scene;
        private bool external, paused;
        private string failure;
        private float remaining;
        private string capturePath;
        private int captureTicks, captureFrames = -1;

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
                session = new PracticeSessionHost(Resources.Load<TextAsset>("RaidPractice"), scene.Models);
            }
            catch (Exception error) { Fail(error); }
        }

        /// <summary>Web host: build the stage from the shared configuration, then report the models.</summary>
        public void Configure(string json)
        {
            try
            {
                var rules = JsonUtility.FromJson<PracticeContract.Configuration>(json);
                scene?.Dispose();
                scene = new PracticeScene(gameObject, PracticeLook.Read(rules.look));
                scene.Configure(rules);
                RaidHostModels(JsonUtility.ToJson(scene.Models));
            }
            catch (Exception error) { Fail(error); }
        }

        /// <summary>Web host: draw one frame computed by the page.</summary>
        public void ApplyFrame(string json)
        {
            if (failure != null || scene == null) return;
            try { scene.Draw(JsonUtility.FromJson<PracticeContract.Frame>(json)); }
            catch (Exception error) { Fail(error); }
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
            if (external || paused || session == null || failure != null) return;
            try
            {
                if (!session.PollReady()) return;
                if (scene.Rules == null)
                {
                    scene.Configure(session.Rules);
                    Debug.Log($"Raid Unity stage ready. rules={session.Rules.rulesVersion} tickRate={session.Rules.tickRate}");
                }
                if (capturePath != null)
                {
                    Capture();
                    return;
                }

                ReadControls();
                var tickSeconds = 1f / session.Rules.tickRate;
                remaining = Mathf.Min(remaining + Time.unscaledDeltaTime, 5 * tickSeconds);
                while (remaining >= tickSeconds)
                {
                    remaining -= tickSeconds;
                    var step = session.Step(input);
                    if (step.tick == 1) Debug.Log("Raid Unity stage advanced its first tick.");
                    input.jump = input.shoot = false;
                    input.skill = "";
                }
                // Draw between ticks like the web field: subtick interpolation, real-time clips.
                frame = session.Frame(remaining / tickSeconds, Time.unscaledDeltaTime);
                scene.Draw(frame);
            }
            catch (Exception error) { Fail(error); }
        }

        /// <summary>Deterministic still for visual comparison: N idle ticks, then one frame.</summary>
        private void Capture()
        {
            if (captureFrames < 0)
            {
                for (var n = 0; n < captureTicks; n++) session.Step(input);
                frame = session.Frame(0, (float)captureTicks / session.Rules.tickRate);
                scene.Draw(frame);
                captureFrames = 0;
                return;
            }
            scene.Draw(frame);
            captureFrames++;
            if (captureFrames == 3)
            {
                ScreenCapture.CaptureScreenshot(capturePath);
                Debug.Log($"Raid Unity capture: {capturePath} ticks={captureTicks} size={Screen.width}x{Screen.height}");
            }
            if (captureFrames == 10) Application.Quit();
        }

        private void ReadControls()
        {
            input.right = Axis(KeyCode.D, KeyCode.RightArrow, KeyCode.A, KeyCode.LeftArrow);
            input.forward = Axis(KeyCode.W, KeyCode.UpArrow, KeyCode.S, KeyCode.DownArrow);
            input.jump |= Input.GetKeyDown(KeyCode.Space);
            input.shoot |= Input.GetMouseButtonDown(0);
            if (Input.GetKeyDown(KeyCode.Tab)) input.auto = !input.auto;
            if (Input.GetKeyDown(KeyCode.Alpha1)) input.skill = "q";
            if (Input.GetKeyDown(KeyCode.Alpha2)) input.skill = "w";
            if (Input.GetKeyDown(KeyCode.Alpha3)) input.skill = "e";
            if (Input.GetKeyDown(KeyCode.Alpha4)) input.skill = "r";
            var ray = scene.View.ScreenPointToRay(Input.mousePosition);
            input.aimWorld = new Plane(Vector3.up, Vector3.zero).Raycast(ray, out float distance);
            if (input.aimWorld)
            {
                var point = ray.GetPoint(distance);
                input.aimX = point.x;
                input.aimZ = point.z;
            }
        }

        private static float Axis(KeyCode positive, KeyCode alternatePositive, KeyCode negative, KeyCode alternateNegative)
        {
            return (Input.GetKey(positive) || Input.GetKey(alternatePositive) ? 1 : 0)
                 - (Input.GetKey(negative) || Input.GetKey(alternateNegative) ? 1 : 0);
        }

        private void OnApplicationFocus(bool focused)
        {
            if (external) return;
            paused = !focused && !Application.isBatchMode && capturePath == null;
            remaining = 0;
            input.jump = input.shoot = false;
            input.skill = "";
            if (paused) session?.ReleaseControls();
        }

        private void OnGUI()
        {
            if (failure != null)
            {
                GUI.Box(new Rect(12, 12, Screen.width - 24, 60), failure);
                return;
            }
            // Native fallback HUD until the shared UI bundle is hosted in WebView2.
            if (external || capturePath != null || frame?.hud?.runners == null || frame.hud.runners.Length < 2) return;
            var hero = frame.hud.runners[0];
            GUI.Box(new Rect(12, 12, 220, 27), $"Hammer  {hero.hp:0}/{hero.maxHp:0}       Kills  {hero.kills}");
            float skillWidth = Mathf.Min(108, (Screen.width - 20) / 4f);
            for (int i = 0; i < SkillNames.Length; i++)
            {
                float seconds = (float)hero.cooldowns[i] / session.Rules.tickRate;
                string cooldown = seconds > 0 ? $"  {seconds:0.0}s" : "";
                GUI.Box(new Rect((Screen.width - 4 * skillWidth) / 2 + i * skillWidth,
                    Screen.height - 57, skillWidth - 3, 28), $"{i + 1}  {SkillNames[i]}{cooldown}");
            }
            GUI.Box(new Rect(0, Screen.height - 25, Screen.width, 25),
                $"WASD Move  ·  Space Jump  ·  Click Attack  ·  Tab Auto {(input.auto ? "On" : "Off")}");
        }

        private void Fail(Exception error)
        {
            failure = error.Message;
            Debug.LogException(error);
            if (external) RaidHostFailed(error.ToString());
        }

        private void OnDestroy()
        {
            session?.Dispose();
            scene?.Dispose();
        }
    }
}
