using System;
using System.Diagnostics;
using Puerts;
using UnityEngine;
using W = RunAndRaid.UnityHost.StageContract;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// Runs the shared TS practice session (engines/unity/practice-bridge.ts) inside PuerTS for the
    /// editor and standalone players. It hands over the same contract messages the page sends.
    /// </summary>
    public sealed class PracticeScript : IDisposable
    {
        [Serializable]
        public sealed class InputFrame
        {
            public float right, forward, aimX, aimZ;
            public bool jump, auto, shoot, aimWorld;
            public string skill = "";
        }

        [Serializable] public sealed class StepResult { public int tick; public float height; public bool player, enemy; }
        [Serializable] public sealed class Combatant { public float x, z, hp, maxHp; public int kills; public int[] cooldowns; }
        [Serializable] public sealed class Hud { public int tick; public Combatant[] combatants; public bool playerTookHit, enemyTookHit; }
        [Serializable] public sealed class Conformance { public string stage, frame; }

        private readonly ScriptEnv env;
        private bool started;

        public int TickRate { get; private set; }
        public int RulesVersion { get; private set; }
        /// <summary>The `Stage` message of the session, as wire JSON.</summary>
        public string Stage { get; private set; }
        /// <summary>The `Warm` message of the session: what its match draws.</summary>
        public string Warm { get; private set; }

        public PracticeScript(TextAsset bundle)
        {
            if (!bundle) throw new InvalidOperationException("Run engines/unity/setup.ps1 to build RaidPractice.bytes.");
            env = new ScriptEnv(new BackendQuickJS());
            try
            {
                env.Eval(bundle.text);
                env.Eval(@"globalThis.raidError = '';
                    RaidUnity.open().then(session => { globalThis.raidPractice = session; },
                    error => { globalThis.raidError = String(error.stack || error); });");
            }
            catch
            {
                env.Dispose();
                throw;
            }
        }

        /// <summary>Whether the session has opened. It throws the session's error if it could not.</summary>
        public bool PollReady()
        {
            if (Stage != null) return true;
            env.Tick();
            var error = env.Eval<string>("globalThis.raidError");
            if (!string.IsNullOrEmpty(error)) throw new InvalidOperationException(error);
            if (!env.Eval<bool>("!!globalThis.raidPractice")) return false;
            TickRate = env.Eval<int>("raidPractice.tickRate");
            RulesVersion = env.Eval<int>("raidPractice.rulesVersion");
            if (TickRate <= 0) throw new InvalidOperationException("Invalid practice tick rate.");
            Warm = env.Eval<string>("raidPractice.warm");
            Stage = env.Eval<string>("raidPractice.stage");
            return true;
        }

        /// <summary>Wait for the session to open, as a batch check does.</summary>
        public void WaitReady(double seconds)
        {
            var wait = Stopwatch.StartNew();
            while (!PollReady())
                if (wait.Elapsed.TotalSeconds > seconds)
                    throw new TimeoutException("TS practice session did not start.");
        }

        /// <summary>Hand the session the stage's report, which its frames are built from.</summary>
        public void Start(W.Report report)
        {
            Call("raidPractice.start", JsonUtility.ToJson(report));
            started = true;
        }

        public bool Started => started;

        /// <summary>Hand the session the poses the stage measured after drawing the last frame.</summary>
        public void Poses(W.Poses poses)
        {
            if (poses?.bones != null && poses.bones.Length > 0) Call("raidPractice.poses", JsonUtility.ToJson(poses));
        }

        /// <summary>Every hero's default model and the turrets heroes deploy, as a `Models` message.</summary>
        public W.Models HeroModels() => JsonUtility.FromJson<W.Models>(env.Eval<string>("RaidUnity.heroModels()"));

        public W.Frame Frame(float subtick, float dt) =>
            JsonUtility.FromJson<W.Frame>(env.Eval<string>(FormattableString.Invariant($"raidPractice.frame({subtick}, {dt})")));

        public Hud ReadHud() => JsonUtility.FromJson<Hud>(env.Eval<string>("raidPractice.hud()"));

        public StepResult Step(InputFrame input) =>
            JsonUtility.FromJson<StepResult>(env.Eval<string>("raidPractice.step(" + JsonUtility.ToJson(input) + ")"));

        public void ReleaseControls()
        {
            if (Stage != null) env.Eval("raidPractice.releaseControls()");
        }

        /// <summary>The shared conformance scene with every draw kind, for checks.</summary>
        public Conformance ConformanceScene(float seconds) =>
            JsonUtility.FromJson<Conformance>(env.Eval<string>(
                FormattableString.Invariant($"JSON.stringify(RaidUnity.conformance({seconds}))")));

        [Serializable] public sealed class ModeStage { public string mode, stage; }
        [Serializable] private sealed class ModeStages { public ModeStage[] stages; }

        /// <summary>Every mode's stage as its scene builder makes it (practice-bridge.ts `modes`), for checks.</summary>
        public ModeStage[] Modes(double seconds)
        {
            env.Eval(@"globalThis.raidModes = undefined;
                RaidUnity.modes().then(modes => { globalThis.raidModes = modes; },
                error => { globalThis.raidError = String(error.stack || error); });");
            var wait = Stopwatch.StartNew();
            while (true)
            {
                env.Tick();
                var error = env.Eval<string>("globalThis.raidError");
                if (!string.IsNullOrEmpty(error)) throw new InvalidOperationException(error);
                if (env.Eval<bool>("!!globalThis.raidModes")) break;
                if (wait.Elapsed.TotalSeconds > seconds) throw new TimeoutException("TS mode stages did not open.");
            }
            return JsonUtility.FromJson<ModeStages>(env.Eval<string>("JSON.stringify({ stages: raidModes.stages })")).stages;
        }

        /// <summary>The first frame of a mode's scene, from the report its stage answered.</summary>
        public W.Frame ModeFrame(string mode, W.Report report) =>
            JsonUtility.FromJson<W.Frame>(env.Eval<string>("raidModes.frame(" + Quote(mode) + ", " + Quote(JsonUtility.ToJson(report)) + ")"));

        private void Call(string function, string json) =>
            env.Eval(function + "(" + Quote(json) + ")");

        /// <summary>A JS string literal of `text`.</summary>
        private static string Quote(string text)
        {
            var quoted = new System.Text.StringBuilder(text.Length + 2).Append('"');
            foreach (var c in text)
            {
                if (c == '"' || c == '\\') quoted.Append('\\').Append(c);
                else if (c < ' ' || c == (char)0x2028 || c == (char)0x2029) quoted.Append("\\u").Append(((int)c).ToString("x4"));
                else quoted.Append(c);
            }
            return quoted.Append('"').ToString();
        }

        public void Dispose() => env.Dispose();
    }
}
