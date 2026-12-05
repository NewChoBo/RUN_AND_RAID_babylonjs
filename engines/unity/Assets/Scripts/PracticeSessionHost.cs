using System;
using Puerts;
using UnityEngine;

namespace RunAndRaid.UnityHost
{
    /// <summary>
    /// JSON contract shared with src/presentation/survivors/survival-transport.ts.
    /// The web host sends the same frame through SendMessage; the native host reads it from PuerTS.
    /// </summary>
    public static class PracticeContract
    {
        [Serializable] public sealed class Lens { public float fov, near, far; }
        [Serializable] public sealed class CameraFrame { public Vector3 eye, look; }
        [Serializable] public sealed class Runner { public float x, z, hp, maxHp; public int kills; public int[] cooldowns; }
        [Serializable] public sealed class Clip { public string name; public float length; }
        [Serializable] public sealed class Models { public Clip[] hero, slime; public float heroHeight; public Box heroBox, slimeBox; }
        [Serializable] public sealed class Box { public float halfWidth, halfDepth, height; }
        [Serializable] public sealed class TerrainTint { public float blend, shade; }
        [Serializable] public sealed class Prop { public float x, y, z, yaw, width, height, depth; public string kind; }
        [Serializable] public sealed class ClipSample { public string clip; public float seconds; public bool loop; }
        [Serializable] public sealed class FadeSample { public string clip; public float seconds; public bool loop; public float weight; public bool legs; }

        [Serializable]
        public sealed class Actor
        {
            public int slot;
            public string kind;
            public bool visible, hasYaw, hit, ally;
            public Vector3 position;
            public float yaw, hp, barrier, max, barHeight, barWidth, barThickness;
            public ClipSample body, legs;
            public FadeSample fade;
        }

        [Serializable] public sealed class Tell { public float x, z, opacity, radius; }
        [Serializable] public sealed class Ring { public float x, z, radius; }
        [Serializable] public sealed class AimLine { public float x, z, yaw, distance; }
        [Serializable] public sealed class Polyline { public string id, name, color; public Vector3[] points; }
        [Serializable] public sealed class LinePose { public string id; public Vector3 position; public float yaw, length; }
        [Serializable] public sealed class Aim { public LinePose[] lines; public string color; public Ring[] rings; public AimLine line; }
        [Serializable] public sealed class Hud { public int tick; public Runner[] runners; public bool playerTookHit, enemyTookHit; }

        [Serializable]
        public sealed class Frame
        {
            public CameraFrame camera;
            public Actor[] actors;
            public Tell tell;
            public Aim aim;
            public Hud hud;
        }

        [Serializable] public sealed class Fill { public float[] direction, color, ground; public float intensity; }
        [Serializable] public sealed class Sun { public float[] direction, color; public float intensity; }
        [Serializable] public sealed class Vignette { public float stretch, weight; public float[] color; }
        [Serializable] public sealed class Enhanced { public Sun rim; public Vignette vignette; }

        [Serializable]
        public sealed class Levels
        {
            public float saturation, contrast, exposure, fillIntensity, sunIntensity, rimIntensity, vignetteWeight, bloomWeight;
        }

        [Serializable]
        public sealed class Lighting
        {
            public Fill fill;
            public Sun sun;
            public Enhanced enhanced;
            public Levels levels;
            public float shadowDarkness;
            public bool toneMapping;
        }

        [Serializable]
        public sealed class Configuration
        {
            public int tickRate, rulesVersion;
            public float fieldSize, outsideSize, outsideY, heroScale, slimeScale, groundRepeat;
            public int subdivisions;
            public TerrainTint[] terrain;
            public Prop[] props;
            public string grassColor, pathColor, stoneColor, scrubColor;
            public Lens lens;
            public StageContract.CarriedBone[] heroCarriedBones;
            public Polyline[] aimPolylines;
            public Lighting lighting;
            /// <summary>Optional comma-separated look features to disable, for cause comparison.</summary>
            public string look;
        }

        [Serializable] public sealed class StepResult { public int tick; public float height; public bool player, enemy; }
    }

    /// <summary>Runs the shared TS practice session inside PuerTS for native and standalone web builds.</summary>
    public sealed class PracticeSessionHost : IDisposable
    {
        [Serializable]
        public sealed class InputFrame
        {
            public float right, forward, aimX, aimZ;
            public bool jump, auto, shoot, aimWorld;
            public string skill = "";
        }

        private readonly ScriptEnv env;
        public PracticeContract.Configuration Rules { get; private set; }

        public PracticeSessionHost(TextAsset bundle, PracticeContract.Models models = null)
        {
            if (!bundle) throw new InvalidOperationException("Run engines/unity/setup.ps1 to build RaidPractice.bytes.");
            env = new ScriptEnv(new BackendQuickJS());
            try
            {
                env.Eval(bundle.text);
                env.Eval(@"globalThis.raidError = '';
                    RaidUnity.open(" + (models == null ? "" : JsonUtility.ToJson(models)) + @").then(session => { globalThis.raidPractice = session; },
                    error => { globalThis.raidError = String(error.stack || error); });");
            }
            catch
            {
                env.Dispose();
                throw;
            }
        }

        public bool PollReady()
        {
            if (Rules != null) return true;
            env.Tick();
            var error = env.Eval<string>("globalThis.raidError");
            if (!string.IsNullOrEmpty(error)) throw new InvalidOperationException(error);
            var config = env.Eval<string>("globalThis.raidPractice?.configuration ?? ''");
            if (string.IsNullOrEmpty(config)) return false;
            Rules = JsonUtility.FromJson<PracticeContract.Configuration>(config);
            if (Rules.tickRate <= 0) throw new InvalidOperationException("Invalid practice tick rate.");
            return true;
        }

        public PracticeContract.Frame Frame(float subtick, float dt) =>
            JsonUtility.FromJson<PracticeContract.Frame>(env.Eval<string>(
                FormattableString.Invariant($"raidPractice.frame({subtick}, {dt})")));

        public PracticeContract.StepResult Step(InputFrame input) =>
            JsonUtility.FromJson<PracticeContract.StepResult>(
                env.Eval<string>("raidPractice.step(" + JsonUtility.ToJson(input) + ")"));

        public void ReleaseControls()
        {
            if (Rules != null) env.Eval("raidPractice.releaseControls()");
        }

        public void Dispose() => env.Dispose();
    }
}
