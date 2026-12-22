// The control bar names the current chapter; a click opens the list beside the video, as on YouTube.
export function chapterPanel(video: HTMLVideoElement, chapters: TextTrack) {
  const button = document.querySelector<HTMLButtonElement>('#chapter')!;
  const panel = document.querySelector<HTMLElement>('#chapters')!;
  const list = panel.querySelector('ol')!;
  const thumbnails = [...video.textTracks].find(track => track.label === 'thumbnails')!;
  const cues = (track: TextTrack) => [...track.cues ?? []] as VTTCue[];

  const toggle = (open: boolean) => {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    // The panel is outside the fullscreen player.
    if (open && document.fullscreenElement) void document.exitFullscreen();
  };
  const mark = () => {
    const now = cues(chapters).findLastIndex(cue => cue.startTime <= video.currentTime);
    button.firstElementChild!.textContent = cues(chapters)[now]?.text ?? '';
    for (const [index, row] of [...list.children].entries()) row.toggleAttribute('aria-current', index === now);
  };
  const fill = () => {
    list.replaceChildren(...cues(chapters).map(cue => {
      const row = document.createElement('li'), jump = document.createElement('button'), label = document.createElement('span');
      const time = `${Math.floor(cue.startTime / 60)}:${String(Math.floor(cue.startTime % 60)).padStart(2, '0')}`;
      label.append(Object.assign(document.createElement('b'), { textContent: cue.text }), Object.assign(document.createElement('small'), { textContent: time }));
      jump.type = 'button';
      jump.append(thumbnail(cues(thumbnails).findLast(image => image.startTime < cue.endTime)), label);
      // Blurred, so Space plays or pauses instead of jumping again.
      jump.addEventListener('click', () => { video.currentTime = cue.startTime; jump.blur(); });
      row.append(jump);
      return row;
    }));
    mark();
  };

  button.addEventListener('click', () => { toggle(panel.hidden !== false); button.blur(); });
  panel.querySelector('header button')!.addEventListener('click', () => toggle(false));
  for (const track of document.querySelectorAll('track')) track.addEventListener('load', fill);
  chapters.addEventListener('cuechange', mark);
  video.addEventListener('seeked', mark);
  fill();
}

// A thumbnail cue names its tile of the sprite, as thumbnails.jpg#xywh=0,180,320,180.
function thumbnail(cue: VTTCue | undefined): HTMLElement {
  const image = document.createElement('i');
  const [x, y, width, height] = cue?.text.split('=')[1]?.split(',').map(Number) ?? [];
  if (width) Object.assign(image.style, { width: `${width}px`, height: `${height}px`, backgroundPosition: `-${x}px -${y}px`, zoom: String(100 / width) });
  return image;
}
