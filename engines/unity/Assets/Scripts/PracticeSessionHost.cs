using System;
using Puerts;
using UnityEngine;

namespace RunAndRaid.UnityHost
{
    public sealed class PracticeSessionHost : IDisposable
    {
        [Serializable]
        public sealed class InputFrame
        {
            public float right, forward, aimX, aimZ;
            public bool jump, auto, shoot, aimWorld;
            public string skill = "";
        }

        [Serializable] public sealed class Lens { public float fov, near, far; }
        [Serializable] public sealed class CameraFrame { public Vector3 eye, look; }
        [Serializable] public sealed class Runner { public float x, z, hp, maxHp; public int kills; public int[] cooldowns; }
        [Serializable] public sealed class Pose { public string clip; public float seconds; public bool loop; }
        [Serializable] public sealed class Clip { public string name; public float length; }
        [Serializable] public sealed class Models { public Clip[] hero, slime; public float heroHeight; }
        [Serializable] public sealed class TerrainTint { public float blend, shade; }
        [Serializable] public sealed class Prop { public float x, z, yaw, width, height; public string kind; }
        [Serializable]
        public sealed class Frame
        {
            public int tick;
            public float height, facing;
            public CameraFrame camera;
            public Runner[] runners;
            public Pose heroPose, slimePose;
            public float slimeYaw, slimeHeight;
            public bool playerTookHit, enemyTookHit;
        }

        [Serializable]
        public sealed class Configuration
        {
            public int tickRate, rulesVersion;
            public float fieldSize;
            public float heroScale, slimeScale;
            public int subdivisions;
            public TerrainTint[] terrain;
            public Prop[] props;
            public string grassColor, pathColor, stoneColor, scrubColor;
            public Lens lens;
        }

        private readonly ScriptEnv env;
        public Configuration Rules { get; private set; }

        public PracticeSessionHost(TextAsset bundle, Models models = null)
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
            Rules = JsonUtility.FromJson<Configuration>(config);
            if (Rules.tickRate <= 0) throw new InvalidOperationException("Invalid practice tick rate.");
            return true;
        }

        public Frame Read() => JsonUtility.FromJson<Frame>(env.Eval<string>("raidPractice.read()"));

        public Frame Step(InputFrame input)
        {
            var state = env.Eval<string>("raidPractice.step(" + JsonUtility.ToJson(input) + ")");
            return JsonUtility.FromJson<Frame>(state);
        }

        public void ReleaseControls()
        {
            if (Rules != null) env.Eval("raidPractice.releaseControls()");
        }

        public void Dispose() => env.Dispose();
    }
}
