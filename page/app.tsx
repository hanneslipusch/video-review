import { effect } from '@preact/signals';
import { createElement, Fragment, render } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { items, wanted } from './data';
import { Large } from './large';
import { Hints, keep, keyed } from './keys';
import { phone, root, settle, top } from './layout';
import { Item, Letters, wide } from './looks';
import { Ask, Bar, Feedback, Head, Rows } from './parts';
import { Icon, load } from './picture';
import { at, large, shrink } from './store';
import { say } from './words';

function App() {
  const i = at.value, dock = useRef<HTMLElement>(null), small = phone();
  useLayoutEffect(() => { top(); }, [i]);
  useLayoutEffect(keep);
  // What stands on the bar must know how high it is; while you write, your text stays beside it.
  useLayoutEffect(() => { new ResizeObserver(([e]) => { root.style.setProperty('--dock', `${e!.borderBoxSize[0]!.blockSize}px`); settle(); }).observe(dock.current!); }, []);
  return (
    <main class={small ? 'phone' : 'desk'} data-item={items[i]!.name} style={{ '--wide': `${wide(i)}px` }}>
      <div class="page" key={items[i]!.name} inert={!!large.value}>{!small && <Head i={i} />}<Item i={i} /></div>
      {large.value && <Large key={i} i={i} />}
      <footer class="dock" ref={dock}>{large.value ? <div class="letters"><button class="tool" data-close aria-label={say.close} {...keyed('Escape', say.close)} onClick={shrink}><Icon d="M18 6 6 18M6 6l12 12" /></button><Rows i={i} /><Feedback /></div> : small && <><Letters i={i} /><Head i={i} /></>}<Bar i={i} /></footer>
      {wanted && <Ask />}
      <Hints />
    </main>
  );
}

effect(() => { load(at.value); load(at.value + 1); });
render(<App />, document.body);
