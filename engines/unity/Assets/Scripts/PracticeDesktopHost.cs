#if UNITY_STANDALONE_WIN && !UNITY_EDITOR
using System;
using System.IO;
using System.Runtime.InteropServices;
using UnityEngine;

namespace RunAndRaid.UnityHost
{
    // WebView2 owns the same UI and TypeScript session as the browser. This host moves
    // scene messages to Unity's main thread and leaves all game input in the shared UI.
    internal sealed class PracticeDesktopHost : IDisposable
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

        public static PracticeDesktopHost Open()
        {
            var assets = Path.Combine(Application.streamingAssetsPath, "Ui");
            if (!File.Exists(Path.Combine(assets, "index.html")))
                throw new InvalidOperationException("The shared UI bundle is missing. Rebuild with setup.ps1 -BuildWindows.");
            if (RaidUiStart(assets, Path.Combine(Application.persistentDataPath, "WebView2")) == 0)
                throw new InvalidOperationException("Could not start the shared UI window.");
            return new PracticeDesktopHost();
        }

        public void Poll(PracticeStage stage)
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
                    stage.CloseScene();
                    Post("started");
                }
                else if (message.session == activeSession)
                {
                    switch (message.kind)
                    {
                        case "configure":
                            latestFrame = null;
                            stage.Configure(message.data);
                            break;
                        case "frame":
                            latestFrame = message.data;
                            break;
                        case "close":
                            latestFrame = null;
                            activeSession = 0;
                            stage.CloseScene();
                            break;
                    }
                }
            }
            if (latestFrame != null) stage.ApplyFrame(latestFrame);
        }

        public void Post(string kind, string data = "") => RaidUiPost(JsonUtility.ToJson(
            new Message { session = activeSession, kind = kind, data = data }));

        public void Dispose() => RaidUiStop();
    }
}
#endif
