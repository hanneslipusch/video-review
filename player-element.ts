import { createPlayer, orientationLockFeature, videoFeatures } from '@videojs/html';
import { registerIcons } from '@videojs/html/icons';
import { captionsOffIcon, captionsOnIcon, chevronIcon, fullscreenEnterIcon, fullscreenExitIcon, pauseIcon, playIcon, restartIcon, spinnerIcon, volumeHighIcon, volumeLowIcon, volumeOffIcon } from '@videojs/html/icons/neutral';

// Markup follows the editable Neutral Video Skin: https://videojs.org/docs/framework/html/guides/customize-skins#style-skin-source
registerIcons('neutral', {
  'captions-off': captionsOffIcon, 'captions-on': captionsOnIcon, chevron: chevronIcon,
  'fullscreen-enter': fullscreenEnterIcon, 'fullscreen-exit': fullscreenExitIcon,
  pause: pauseIcon, play: playIcon, restart: restartIcon, spinner: spinnerIcon,
  'volume-high': volumeHighIcon, 'volume-low': volumeLowIcon, 'volume-off': volumeOffIcon,
});

const { PlayerElement } = createPlayer({ features: [...videoFeatures, orientationLockFeature] });
customElements.define('video-player', class extends PlayerElement {});
