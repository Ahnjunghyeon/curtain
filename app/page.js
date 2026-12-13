'use client';

import { useEffect, useRef, useState } from 'react';
import { foldCount, paintFolds } from './fabric';
import { createMotion, handleWidth } from './motion';

function Grip({ handle, motion, bridge }) {
  const pointer = useRef(null);

  const suppressClick = useRef(false);

  function release(event, aborted) {
    const gesture = pointer.current;
    if (gesture?.id !== event.pointerId) return;
    pointer.current = null;
    const rect = event.currentTarget.getBoundingClientRect();
    const underPointer = event.clientX >= rect.left && event.clientX < rect.right &&
      event.clientY >= rect.top && event.clientY < rect.bottom;
    if (aborted || !underPointer) bridge?.command('handle-leave');
    suppressClick.current = aborted || gesture.dragging;
    if (!gesture.dragging) return;
    if (aborted) motion.current.abortDrag();
    else motion.current.move(event.screenX, true);
  }

  return <button className="grip moving-grip" ref={handle} aria-label="커튼 열기 또는 닫기"
    onPointerEnter={() => bridge?.command('handle-enter')}
    onPointerLeave={() => { if (!pointer.current) bridge?.command('handle-leave'); }}
    onPointerDown={(event) => {
      if (event.button !== 0 || pointer.current !== null || !motion.current?.isIdle()) return;
      bridge?.command('handle-enter');
      event.currentTarget.setPointerCapture(event.pointerId);
      suppressClick.current = false;
      pointer.current = { id: event.pointerId, anchor: event.screenX, dragging: false };
    }}
    onPointerMove={(event) => {
      const gesture = pointer.current;
      if (gesture?.id !== event.pointerId) return;
      if (!gesture.dragging) {
        if (Math.abs(event.screenX - gesture.anchor) < 4) return;
        gesture.dragging = true;
        motion.current.start('drag', gesture.anchor);
      }
      motion.current.move(event.screenX, false);
    }}
    onPointerUp={(event) => release(event, false)}
    onLostPointerCapture={(event) => release(event, true)}
    onPointerCancel={(event) => release(event, true)}
    onClick={(event) => {
      if (!suppressClick.current || event.detail === 0) motion.current?.start('auto');
    }}
    onContextMenu={(event) => {
      if (!bridge) return;
      event.preventDefault();
      bridge.command('menu');
    }}
  >
    {bridge && <span className="grip-label" aria-hidden="true" />}
  </button>;
}

function PreviewControls({ theme, choose, close }) {
  return <section className="web-copy">
    <div className="palette" role="group" aria-label="커튼 색상">
      <button aria-pressed={theme === 'red'} onClick={() => choose('red')}>주홍색</button>
      <button aria-pressed={theme === 'teal'} onClick={() => choose('teal')}>청록색</button>
    </div>
    <button className="demo-button" onClick={close}>커튼 닫기</button>
  </section>;
}

function Stage({ bridge }) {
  const [busy, setBusy] = useState(false);
  const [theme, setTheme] = useState('teal');
  const cloth = useRef(null);
  const handle = useRef(null);
  const motion = useRef(null);

  useEffect(() => {
    const grip = handle.current;
    let displayWidth = bridge ? screen.width : innerWidth;
    const fabric = cloth.current;
    const folds = fabric.children;
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const controller = createMotion({
      width: () => bridge ? displayWidth : innerWidth,
      expand() {
        if (bridge) bridge.command('expand');
        else setBusy(true);
      },
      paint(progress, lag, moving, closed) {
        const left = (innerWidth - handleWidth) * (1 - progress);
        const edge = left + 14 - 15 * progress;
        grip.style.transform = 'translate3d(' + left + 'px,-50%,0)';
        grip.style.setProperty('--swing', -lag * .18 + 'deg');
        grip.classList.toggle('reverse-grip', closed);
        grip.style.visibility = 'visible';
        fabric.hidden = progress === 0 && !lag;
        fabric.classList.toggle('unfolding', moving && !reducedMotion);
        if (fabric.hidden) return;
        if (!moving) {
          fabric.style.clipPath = 'none';
          fabric.style.setProperty('--edge', '0px');
          return;
        }

        // Keep the seam fixed to the ring at 50% and let the ends trail.
        const seam = [];
        for (let step = 8; step >= 0; step--) {
          const height = step / 8;
          const distance = 2 * height - 1;
          const x = edge + lag * distance ** 2 * (.6 + .65 * height);
          seam.push(x.toFixed(2) + 'px ' + height * 100 + '%');
        }
        fabric.style.clipPath = 'polygon(100% 0,100% 100%,' + seam.join(',') + ')';
        fabric.style.setProperty('--edge', Math.max(0, edge) + 'px');
        if (!reducedMotion) paintFolds(folds, { width: innerWidth, height: innerHeight, edge, progress, lag });
      },
      settle(closed) {
        if (!closed) {
          if (bridge) bridge.command('collapse');
          else setBusy(false);
        }
      },
    });
    motion.current = controller;
    const unsubscribe = bridge?.listen((event) => {
      if (event.type === 'display') displayWidth = event.width;
      if (event.type === 'theme') setTheme(event.theme);
      if (event.type === 'toggle') controller.start('auto');
      if (event.type === 'preview') controller.start('preview');
      if (event.type === 'reset') controller.reset();
    });
    if (!bridge) {
      try { if (localStorage.getItem('curtain-color') === 'red') setTheme('red'); } catch {}
    }
    const key = (event) => { if (event.key === 'Escape') controller.reset(); };
    window.addEventListener('resize', controller.redraw);
    window.addEventListener('blur', controller.abortDrag);
    window.addEventListener('keydown', key);
    controller.redraw();
    bridge?.command('ready');
    return () => {
      unsubscribe?.();
      window.removeEventListener('resize', controller.redraw);
      window.removeEventListener('blur', controller.abortDrag);
      window.removeEventListener('keydown', key);
      controller.dispose();
    };
  }, [bridge]);

  function choose(color) {
    setTheme(color);
    try { localStorage.setItem('curtain-color', color); } catch {}
  }

  return <main className={bridge ? 'stage' : 'stage web-stage'}>
    {!bridge && !busy && <PreviewControls theme={theme} choose={choose}
      close={() => motion.current.start('auto')} />}
    <div className="cloth" data-theme={theme} ref={cloth} hidden aria-hidden="true">
      {Array.from({ length: foldCount }, (_, index) =>
        <span className="fold" key={index} style={{ '--sample': index * 100 / (foldCount - 1) + '%' }} />)}
    </div>
    <Grip handle={handle} motion={motion} bridge={bridge} />
  </main>;
}

export default function Page() {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready ? <Stage bridge={window.curtain} /> : null;
}
