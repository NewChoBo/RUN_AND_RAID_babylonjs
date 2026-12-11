// Connects the stage to the page that embeds it. The page passes `raidHost` in the
// createUnityInstance config, which Unity copies onto Module. Each call carries the wire JSON of
// the engine contract's answer.
mergeInto(LibraryManager.library, {
  RaidHostAttached: function () {
    return Module.raidHost ? 1 : 0;
  },
  RaidHostHello: function (json) {
    if (Module.raidHost) Module.raidHost.hello(UTF8ToString(json));
  },
  RaidHostReport: function (json) {
    if (Module.raidHost) Module.raidHost.report(UTF8ToString(json));
  },
  RaidHostPoses: function (json) {
    if (Module.raidHost) Module.raidHost.poses(UTF8ToString(json));
  },
  RaidHostFailed: function (message) {
    if (Module.raidHost) Module.raidHost.failed(UTF8ToString(message));
  },
});
