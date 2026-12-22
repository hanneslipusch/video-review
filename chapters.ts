// The control bar names the current chapter; a click opens the list beside the video, as on YouTube.
export function chapterPanel(video: HTMLVideoElement) {
  const button = document.querySelector<HTMLButtonElement>('#chapter')!;
  const panel = document.querySelector<HTMLElement>('#chapters')!;
  const rows = [...panel.querySelectorAll('li')];
  const starts = rows.map(row => Number(row.querySelector('a')!.hash.slice('#t='.length)));

  const toggle = (open: boolean) => {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    // The panel is outside the fullscreen player.
    if (open && document.fullscreenElement) void document.exitFullscreen();
  };
  // Blurred, so Space plays or pauses instead of pressing the button again.
  button.addEventListener('click', () => { toggle(panel.hidden !== false); button.blur(); });
  panel.querySelector('button')!.addEventListener('click', () => toggle(false));
  video.addEventListener('timeupdate', () => {
    const now = starts.findLastIndex(start => start <= video.currentTime);
    button.firstElementChild!.textContent = rows[now]!.querySelector('b')!.textContent;
    for (const [index, row] of rows.entries()) row.ariaCurrent = index === now ? 'true' : null;
  });
}
