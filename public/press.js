const CANCEL_EVENTS = ['mouseup', 'mouseleave', 'touchend', 'touchcancel', 'pointercancel'];
const MOVE_SLOP_PX = 24;
const SCROLL_GRACE_MS = 200;
const GHOST_MOUSE_MS = 1000;

export function wirePress(btn, { onTap, onHold, hasDouble = false, holdMs = 650, doubleMs = 280 }) {
  let holdTimer = null;
  let tapTimer = null;
  let tapPending = false;
  let longPressed = false;
  let touch = null;
  let lastTouchAt = -Infinity;

  const waitSecondTap = () => {
    tapPending = true;
    tapTimer = setTimeout(() => {
      tapTimer = null;
      tapPending = false;
      onTap();
    }, doubleMs);
  };
  const holdTap = () => {
    clearTimeout(tapTimer);
    tapTimer = null;
  };
  const startPress = () => {
    longPressed = false;
    holdTap();
    clearTimeout(holdTimer);
    btn.classList.add('pressing');
    holdTimer = setTimeout(() => {
      longPressed = true;
      tapPending = false;
      btn.classList.remove('pressing');
      onHold();
    }, holdMs);
  };
  const cancelPress = () => {
    clearTimeout(holdTimer);
    btn.classList.remove('pressing');
    if (tapPending && !tapTimer) waitSecondTap();
  };

  const touchPress = (e) => {
    const point = e?.touches?.[0];
    touch = point ? { x: point.clientX, y: point.clientY, at: performance.now() } : null;
    startPress();
  };
  const touchMove = (e) => {
    const point = e?.touches?.[0];
    if (!touch || !point || Math.hypot(point.clientX - touch.x, point.clientY - touch.y) > MOVE_SLOP_PX) return cancelPress();
    if (e.cancelable && performance.now() - touch.at > SCROLL_GRACE_MS) e.preventDefault();
  };

  btn.addEventListener('mousedown', () => {
    if (performance.now() - lastTouchAt > GHOST_MOUSE_MS) startPress();
  });
  btn.addEventListener('touchstart', touchPress, { passive: true });
  btn.addEventListener('touchmove', touchMove, { passive: false });
  btn.addEventListener('touchend', () => {
    lastTouchAt = performance.now();
  });
  btn.addEventListener('dragstart', (e) => e.preventDefault());
  for (const type of CANCEL_EVENTS) btn.addEventListener(type, cancelPress);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  btn.addEventListener('keydown', (e) => {
    if (e.repeat) e.preventDefault();
  });

  btn.onclick = () => {
    if (longPressed) return;
    if (!hasDouble) return onTap();
    if (!tapPending) return waitSecondTap();
    holdTap();
    tapPending = false;
    onTap('double');
  };
}
