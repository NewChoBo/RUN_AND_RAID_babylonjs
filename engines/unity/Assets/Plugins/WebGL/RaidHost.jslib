// Connects the practice stage to the page that embeds it. The page passes `raidHost` in the
// createUnityInstance config, which Unity copies onto Module.
mergeInto(LibraryManager.library, {
  RaidHostAttached: function () {
    return Module.raidHost ? 1 : 0;
  },
  RaidHostStarted: function () {
    if (Module.raidHost) Module.raidHost.started();
  },
  RaidHostModels: function (json) {
    if (Module.raidHost) Module.raidHost.models(UTF8ToString(json));
  },
  RaidHostFailed: function (message) {
    if (Module.raidHost) Module.raidHost.failed(UTF8ToString(message));
  },
});
