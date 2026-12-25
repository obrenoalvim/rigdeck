const CANCEL_EVENTS = ['mouseup', 'mouseleave', 'touchend', 'touchmove', 'touchcancel', 'pointercancel'];

export function wirePress(btn, { onTap, onHold, hasDouble = false, holdMs = 650, doubleMs = 280 }) {
  let holdTimer = null;
  let tapTimer = null;
  let tapPending = false;
  let longPressed = false;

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

  btn.addEventListener('mousedown', startPress);
  btn.addEventListener('touchstart', startPress, { passive: true });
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
