using System;
using UnityEngine;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// Standalone diagnostics for the editor, a player without a page and deterministic captures:
    /// the TS practice session runs in PuerTS and its contract frames are drawn by the same stage
    /// the page drives.
    /// </summary>
    internal sealed class PracticeFixture : IDisposable
    {
        private static readonly string[] SkillNames = { "Slam", "Leap", "Spin", "Throw" };
        private readonly PracticeScript.InputFrame input = new() { auto = true };
        private readonly PracticeScript session;
        private readonly GameObject host;
        private readonly string capturePath;
        private readonly int captureTicks;
        private UnityStage stage;
        private PracticeScript.Hud hud;
        private bool paused;
        private float remaining;
        private int captureFrames = -1;
        private StageContract.Frame captured;

        public PracticeFixture(GameObject host, string capturePath, int captureTicks)
        {
            this.host = host;
            this.capturePath = capturePath;
            this.captureTicks = captureTicks;
            session = new PracticeScript(Resources.Load<TextAsset>("RaidPractice"));
        }

        public void Update()
        {
            if (paused) return;
            if (!session.PollReady()) return;
            if (stage == null)
            {
                stage = new UnityStage(host, UnityStage.DefaultOptions());
                var report = stage.Load(JsonUtility.FromJson<StageContract.Stage>(session.Stage));
                stage.Warm(JsonUtility.FromJson<StageContract.Warm>(session.Warm));
                session.Start(report);
                Debug.Log($"Raid Unity stage ready. rules={session.RulesVersion} tickRate={session.TickRate}");
            }
            if (capturePath != null)
            {
                Capture();
                return;
            }

            ReadControls();
            var tickSeconds = 1f / session.TickRate;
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
            stage.Present(session.Frame(remaining / tickSeconds, Time.unscaledDeltaTime));
            session.Poses(stage.Poses);
            hud = session.ReadHud();
        }

        /// <summary>Deterministic still for visual comparison: N idle ticks, then one frame.</summary>
        private void Capture()
        {
            if (captureFrames < 0)
            {
                for (var n = 0; n < captureTicks; n++) session.Step(input);
                captured = session.Frame(0, (float)captureTicks / session.TickRate);
                stage.Present(captured);
                captureFrames = 0;
                return;
            }
            stage.Present(captured);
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
            var ray = stage.View.ScreenPointToRay(Input.mousePosition);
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

        public void FocusChanged(bool focused)
        {
            paused = !focused && !Application.isBatchMode && capturePath == null;
            remaining = 0;
            input.jump = input.shoot = false;
            input.skill = "";
            if (paused) session.ReleaseControls();
        }

        public void DrawHud()
        {
            if (capturePath != null || hud?.combatants == null || hud.combatants.Length < 2) return;
            var hero = hud.combatants[0];
            GUI.Box(new Rect(12, 12, 220, 27), $"HP  {hero.hp:0}/{hero.maxHp:0}       Kills  {hero.kills}");
            float skillWidth = Mathf.Min(108, (Screen.width - 20) / 4f);
            for (int i = 0; i < SkillNames.Length && i < (hero.cooldowns?.Length ?? 0); i++)
            {
                float seconds = (float)hero.cooldowns[i] / session.TickRate;
                string cooldown = seconds > 0 ? $"  {seconds:0.0}s" : "";
                GUI.Box(new Rect((Screen.width - 4 * skillWidth) / 2 + i * skillWidth,
                    Screen.height - 57, skillWidth - 3, 28), $"{i + 1}  {SkillNames[i]}{cooldown}");
            }
            GUI.Box(new Rect(0, Screen.height - 25, Screen.width, 25),
                $"WASD Move  ·  Space Jump  ·  Click Attack  ·  Tab Auto {(input.auto ? "On" : "Off")}");
        }

        public void Dispose()
        {
            stage?.Dispose();
            session.Dispose();
        }
    }
}
