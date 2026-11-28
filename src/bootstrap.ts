import { landscapeFrame, mountLandscapeFrame } from './platform/browser/game-navigation.ts';
import { installLandscapeRecovery, requestLandscape } from './platform/browser/landscape.ts';
import { initializeUiLanguage } from './platform/browser/ui-language.ts';
import { installGameGestures } from './platform/browser/game-gestures.ts';
import { launchScreen, showLaunchError } from './ui/title-screen.ts';

installGameGestures();
initializeUiLanguage();
const frame = landscapeFrame();
if (!frame && document.documentElement.hasAttribute('data-mobile')) {
  installLandscapeRecovery();
  void requestLandscape();
  mountLandscapeFrame(requestLandscape, launchScreen);
} else {
  // The child has its own interactive splash. Hand off the mobile host immediately so its
  // real loading stages and recovery button stay visible while route modules download.
  frame?.gameReady();
  void import('./routes.ts')
    .then(({ openInitialRoute }) => openInitialRoute())
    .catch(showLaunchError);
}
