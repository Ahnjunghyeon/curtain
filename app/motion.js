const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
export const handleWidth = 60;

export function createMotion({ width, paint, settle, expand }) {
  let phase = 'open';
  let progress = 0, target = 0, origin = 0, anchor = 0;
  let since = 0, lastTime = 0, frame = 0, timer = 0;
  let lag = 0, velocity = 0;
  let fromClosed = false, preview = false;
  const idle = () => phase === 'open' || phase === 'closed';
  const travel = () => Math.max(1, width() - handleWidth);

  function schedule() {
    if (!frame) frame = requestAnimationFrame(tick);
  }

  function render() {
    paint(progress, lag, !idle(), phase === 'closed');
  }

  function transition(next) {
    clearTimeout(timer);
    phase = next;
    origin = progress;
    since = performance.now();
    schedule();
  }

  function finish(closed) {
    progress = closed ? 1 : 0;
    lag = velocity = 0;
    phase = closed ? 'closed' : 'open';
    render();
    if (preview && closed) {
      phase = 'hold';
      timer = setTimeout(open, 720);
    } else {
      settle(closed);
    }
  }

  function tick(now) {
    frame = 0;
    const before = progress;
    const dt = clamp((now - lastTime) / 1000, .001, .04);
    lastTime = now;
    let done = false;
    const closing = phase === 'closing';
    if (phase === 'drag') {
      progress = target;
    } else {
      const end = closing ? 1 : 0;
      const duration = 100 + Math.abs(end - origin) * 480;
      const t = clamp((now - since) / duration, 0, 1);
      progress = origin + (end - origin) * t * t * (3 - 2 * t);
      done = t === 1;
    }

    // Damped spring on the free fabric, never on the pointer itself.
    const displacement = (progress - before) * travel();
    lag = clamp(lag + displacement * .54, -72, 72);
    const steps = Math.ceil(dt * 120);
    const step = dt / steps;
    for (let i = 0; i < steps; i++) {
      velocity += (-460 * lag - 32 * velocity) * step;
      lag += velocity * step;
    }
    if (Math.abs(lag) < .12 && Math.abs(velocity) < 3) lag = velocity = 0;
    if (done && (!closing || Math.abs(lag) < .5)) return finish(closing);
    render();
    if (phase !== 'drag' || lag || velocity) schedule();
  }

  function start(mode, x) {
    if (!idle() || (mode === 'preview' && phase === 'closed')) return;
    fromClosed = phase === 'closed';
    if (!fromClosed) expand();
    preview = mode === 'preview';
    anchor = x;
    target = progress;
    lastTime = performance.now();
    transition(mode === 'drag' ? 'drag' : fromClosed ? 'opening' : 'closing');
  }

  function abortDrag() {
    if (phase === 'drag') transition(fromClosed ? 'closing' : 'opening');
  }

  function move(x, released) {
    if (phase !== 'drag') return;
    target = clamp((fromClosed ? 1 : 0) + (anchor - x) / travel(), 0, 1);
    const reachesEnd = fromClosed ? target <= 0 : target >= 1;
    if (reachesEnd || released) {
      // Consume the final pointer sample even if it arrived between frames.
      lag = clamp(lag + (target - progress) * travel() * .54, -72, 72);
      progress = target;
      if (reachesEnd) transition(fromClosed ? 'opening' : 'closing');
      else abortDrag();
    } else schedule();
  }

  function open() {
    if (phase === 'open' || phase === 'opening') return;
    preview = false;
    transition('opening');
  }

  function reset() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    frame = timer = 0;
    preview = false;
    finish(false);
  }

  return {
    start, move, abortDrag, open, reset, redraw: render, isIdle: idle,
    dispose() { clearTimeout(timer); cancelAnimationFrame(frame); },
  };
}
