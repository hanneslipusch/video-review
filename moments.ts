import { FPS } from './playback';

// A frame's middle, since on its edge the browser also shows the previous step's caption.
const middle = (frame: number) => (frame + 0.5) / FPS;
export const seek = (video: HTMLVideoElement, seconds: number) => { video.currentTime = middle(Math.floor(seconds * FPS + 1e-6)); };

// The frame on screen, as the browser reports it: currentTime is rounded, so near an edge it can name the frame beside it.
// https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback
let shown = 0;
function follow(video: HTMLVideoElement) {
  video.requestVideoFrameCallback((_, { mediaTime }) => { shown = Math.round(mediaTime * FPS); follow(video); });
}
export const stepFrame = (video: HTMLVideoElement, by: 1 | -1) => { video.currentTime = middle(Math.max(0, shown + by)); };

// A link ending in #t=42 opens the review at second 42. Of the Media Fragments times, only plain seconds:
// https://www.w3.org/TR/media-frags/#naming-time
export function moments(video: HTMLVideoElement) {
  follow(video);
  const open = (hash: string) => {
    const seconds = /^#t=(\d+(?:\.\d+)?)$/.exec(hash)?.[1];
    if (seconds !== undefined) seek(video, Number(seconds));
  };
  open(location.hash);
  addEventListener('hashchange', () => open(location.hash));
  // The browser reports no change when the same moment is clicked twice, so the page's own links seek directly.
  document.addEventListener('click', event => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#t="]');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    open(link.hash);
    // A focused link keeps Space from the player.
    link.blur();
  });

  const copy = document.querySelector<HTMLButtonElement>('#copy-link')!;
  copy.addEventListener('click', async () => {
    copy.blur();
    const link = new URL(`#t=${middle(shown).toFixed(3)}`, location.href).href;
    // Browsers offer the clipboard only over HTTPS or on localhost, and can refuse it.
    try { await navigator.clipboard.writeText(link); } catch { prompt('Link to this moment', link); return; }
    copy.toggleAttribute('data-copied', true);
    setTimeout(() => copy.toggleAttribute('data-copied', false), 1500);
  });
}
