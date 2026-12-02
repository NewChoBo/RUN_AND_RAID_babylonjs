using System;
using System.Diagnostics;
using System.IO;
using Puerts;

public static class RaidPracticeProbe
{
    public static void Run()
    {
        string bundle = Environment.GetEnvironmentVariable("RAID_PROBE_BUNDLE");
        string output = Environment.GetEnvironmentVariable("RAID_PROBE_TRACE");
        if (string.IsNullOrEmpty(bundle) || string.IsNullOrEmpty(output))
            throw new InvalidOperationException("Set RAID_PROBE_BUNDLE and RAID_PROBE_TRACE.");

        using var env = new ScriptEnv(new BackendQuickJS());
        env.Eval(File.ReadAllText(bundle) + @"
globalThis.raidTrace = '';
globalThis.raidFailure = '';
RaidPracticeProbe.runPracticeTrace().then(
    value => { globalThis.raidTrace = JSON.stringify(value); },
    error => { globalThis.raidFailure = String(error.stack || error); }
);");
        var wait = Stopwatch.StartNew();
        while (wait.Elapsed < TimeSpan.FromSeconds(10))
        {
            env.Tick();
            var failure = env.Eval<string>("globalThis.raidFailure");
            if (!string.IsNullOrEmpty(failure)) throw new InvalidOperationException(failure);
            var trace = env.Eval<string>("globalThis.raidTrace");
            if (string.IsNullOrEmpty(trace)) continue;
            File.WriteAllText(output, trace);
            return;
        }

        throw new TimeoutException("Raid practice trace did not finish.");
    }
}
