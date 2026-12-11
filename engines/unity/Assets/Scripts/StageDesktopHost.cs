#if UNITY_STANDALONE_WIN && !UNITY_EDITOR
using System;
using System.IO;
using System.Runtime.InteropServices;
using UnityEngine;

namespace RunAndRaid.UnityHost
{
    // WebView2 owns the same UI and TypeScript session as the browser. This host moves the
    // engine contract's messages to Unity's main thread and leaves all game input in the shared UI.
    internal sealed class StageDesktopHost : IDisposable
    {
        [Serializable]
        private sealed class Message
        {
            public int session;
            public string kind, data;
        }

        [DllImport("RaidWebView", CharSet = CharSet.Unicode)]
        private static extern int RaidUiStart(string assets, string profile);
        [DllImport("RaidWebView")] private static extern IntPtr RaidUiRead();
        [DllImport("RaidWebView", CharSet = CharSet.Unicode)] private static extern void RaidUiPost(string json);
        [DllImport("RaidWebView")] private static extern void RaidUiStop();

        private int activeSession;

        public static StageDesktopHost Open()
        {
            var assets = Path.Combine(Application.streamingAssetsPath, "Ui");
            if (!File.Exists(Path.Combine(assets, "index.html")))
                throw new InvalidOperationException("The shared UI bundle is missing. Rebuild with setup.ps1 -BuildWindows.");
            if (RaidUiStart(assets, Path.Combine(Application.persistentDataPath, "WebView2")) == 0)
                throw new InvalidOperationException("Could not start the shared UI window.");
            return new StageDesktopHost();
        }

        public void Poll(StageHost host)
        {
            string latestFrame = null;
            for (int i = 0; i < 120; i++)
            {
                var pointer = RaidUiRead();
                if (pointer == IntPtr.Zero) break;
                var json = Marshal.PtrToStringUni(pointer);
                if (json.StartsWith("! ", StringComparison.Ordinal))
                    throw new InvalidOperationException(json.Substring(2));
                var message = JsonUtility.FromJson<Message>(json);
                if (message == null || message.session <= 0) continue;
                if (message.kind == "open")
                {
                    latestFrame = null;
                    activeSession = message.session;
                    host.Open();
                    continue;
                }
                if (message.session != activeSession) continue;
                switch (message.kind)
                {
                    case "options":
                        host.SetStageOptions(message.data);
                        break;
                    case "stage":
                        // Frames sent for the last stage do not belong to this one.
                        latestFrame = null;
                        host.LoadStage(message.data);
                        break;
                    case "models":
                        // Frames before the models were made for nodes that may not exist yet.
                        if (latestFrame != null) host.PresentFrame(latestFrame);
                        latestFrame = null;
                        host.PrepareModels(message.data);
                        break;
                    case "warm":
                        if (latestFrame != null) host.PresentFrame(latestFrame);
                        latestFrame = null;
                        host.WarmStage(message.data);
                        break;
                    case "frame":
                        // Only the newest frame of a poll is drawn.
                        latestFrame = message.data;
                        break;
                    case "close":
                        latestFrame = null;
                        activeSession = 0;
                        host.CloseStage();
                        break;
                }
            }
            if (latestFrame != null) host.PresentFrame(latestFrame);
        }

        public void Post(string kind, string data = "") => RaidUiPost(JsonUtility.ToJson(
            new Message { session = activeSession, kind = kind, data = data }));

        public void Dispose() => RaidUiStop();
    }
}
#endif
