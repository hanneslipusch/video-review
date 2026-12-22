// The control bar names the current chapter; a click opens the list beside the video, as on YouTube.
// Returns the second each chapter starts.
export function chapterPanel(video: HTMLVideoElement): number[] {
  const button = document.querySelector<HTMLButtonElement>('#chapter')!;
  const panel = document.querySelector<HTMLElement>('#chapters')!;
  const rows = [...panel.querySelectorAll('li')];
  const starts = rows.map(row => Number(row.querySelector('a')!.hash.slice('#t='.length)));

  const toggle = (open: boolean) => {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  };
  button.addEventListener('click', () => {
    // The panel is outside the fullscreen player, so there a click always leaves fullscreen to show it.
    if (document.fullscreenElement) { toggle(true); void document.exitFullscreen(); } else toggle(panel.hidden !== false);
    // Blurred, so Space plays or pauses instead of pressing the button again.
    button.blur();
  });
  panel.querySelector('button')!.addEventListener('click', () => toggle(false));
  const mark = () => {
    const now = starts.findLastIndex(start => start <= video.currentTime);
    button.firstElementChild!.textContent = rows[now]!.querySelector('b')!.textContent;
    for (const [index, row] of rows.entries()) row.ariaCurrent = index === now ? 'true' : null;
  };
  video.addEventListener('timeupdate', mark);
  mark();
  return starts;
}
