import { useSignal } from '@preact/signals';
import { createElement } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { stood } from './data';
import type { Cell } from './types';

/**
 * A version the agent wrote, in a frame that reaches neither this page nor its server (shell.html). It says where its controls are; everywhere else a pane over it keeps the hand with the page.
 * A changed one shows only when it stands, so a broken one is never seen.
 */
export function Live({ of, cell, off, x, y, scale }: { of: string; cell: Cell; off: boolean; x: number; y: number; scale: number }) {
  const [W, H] = cell.size!, html = cell.html!, good = useSignal(stood.get(of) ?? html), box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const hear = ({ source, data }: MessageEvent) => {
      const frame = [...box.current!.querySelectorAll('iframe')].find(f => f.contentWindow === source); if (!frame) return;
      if (!data) frame.blur();
      else if (typeof data === 'string') navigator.sendBeacon('fault', data);
      else { stood.set(of, good.value = frame.srcdoc); box.current!.querySelector('i')!.style.clipPath = `path(evenodd,"M0 0H${W}V${H}H0z${(data as number[][]).map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}h-${w}z`).join('')}")`; }
    };
    addEventListener('message', hear); return () => removeEventListener('message', hear);
  });
  return <div ref={box} class={off ? 'live off' : 'live'} style={{ width: `${W}px`, height: `${H}px`, transform: `translate(${-x * scale}px, ${-y * scale}px) scale(${scale})` }}>{[...new Set([good.value, html])].map(doc => <iframe key={doc} class={doc === good.value ? '' : 'off'} sandbox="allow-scripts" srcdoc={doc} />)}<i key="" /></div>;
}
