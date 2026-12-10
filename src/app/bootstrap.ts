import {
  landscapeFrame,
  mountLandscapeFrame,
} from '../platform/browser/navigation/game-navigation.ts';
import {
  installLandscapeRecovery,
  requestLandscape,
} from '../platform/browser/device/landscape.ts';
import { initializeUiLanguage } from '../platform/browser/device/ui-language.ts';
import { installGameGestures } from '../platform/browser/device/game-gestures.ts';
import { launchScreen, showLaunchError } from '../features/launch/title-screen.ts';
import { installUiText } from './ui-text.ts';

installGameGestures();
initializeUiLanguage();
installUiText();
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
