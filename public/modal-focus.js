const SECTIONS = '#audio-mixer, #screens, #apps, #widget-panel, #pe-settings, #rest';
const TRAIL = 6;

export function staysActive(node, top) {
  return !top || node === top || node.id === 'toast' || node.tagName === 'DIALOG';
}

export function openerOf(trail, modal) {
  return trail.findLast((node) => node.isConnected && !modal.contains(node)) ?? null;
}

const isOpen = (node) =>
  node.isConnected && (node.classList.contains('picker-overlay') || (node.id === 'pe-settings' ? !node.hidden : node.classList.contains('open')));

function watchModals() {
  let trail = [];
  let stack = [];
  document.addEventListener('focusin', (e) => {
    trail = [...trail.slice(1 - TRAIL), e.target];
  });

  const sync = () => {
    const closed = stack.filter((m) => !isOpen(m.node));
    stack = stack.filter((m) => isOpen(m.node));
    const opened = [...document.querySelectorAll(`${SECTIONS}, .picker-overlay`)].filter((n) => isOpen(n) && !stack.some((m) => m.node === n));
    for (const node of opened) stack.push({ node, opener: openerOf(trail, node) });
    if (!closed.length && !opened.length) return;

    const top = stack.at(-1)?.node;
    for (const node of document.body.children) {
      if (node.tagName !== 'SCRIPT') node.inert = !staysActive(node, top);
    }
    if (opened.length && !top.contains(document.activeElement)) {
      top.tabIndex = -1;
      top.focus({ preventScroll: true });
    }
    const adrift = document.activeElement === document.body || closed.some((m) => m.node.contains(document.activeElement));
    if (closed.length && !opened.length && adrift) {
      closed[0].opener?.focus({ preventScroll: true });
    }
  };

  new MutationObserver(sync).observe(document.body, { childList: true });
  for (const node of document.querySelectorAll(SECTIONS)) {
    new MutationObserver(sync).observe(node, { attributes: true, attributeFilter: ['class', 'hidden'] });
  }
}

if (typeof MutationObserver !== 'undefined') watchModals();
