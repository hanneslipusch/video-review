// A link ending in #t=42 opens the review at second 42: https://www.w3.org/TR/media-frags/#naming-time
export function moments(video: HTMLVideoElement) {
  const open = (hash: string) => {
    const seconds = /^#t=(\d+(?:\.\d+)?)$/.exec(hash)?.[1];
    if (seconds !== undefined) video.currentTime = Number(seconds);
  };
  open(location.hash);
  addEventListener('hashchange', () => open(location.hash));
  // The browser reports no change when the same moment is clicked twice, so the page's own links seek directly.
  document.addEventListener('click', event => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#t="]');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    open(link.hash);
  });

  const copy = document.querySelector<HTMLButtonElement>('#copy-link')!;
  copy.addEventListener('click', async () => {
    copy.blur();
    // The address bar holds the link too, where the clipboard needs HTTPS.
    history.replaceState(null, '', `#t=${Math.floor(video.currentTime * 10) / 10}`);
    await navigator.clipboard.writeText(location.href);
    copy.toggleAttribute('data-copied', true);
    setTimeout(() => copy.toggleAttribute('data-copied', false), 1500);
  });
}
