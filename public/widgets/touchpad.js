import { api } from '../api.js';
import { showToast } from '../toast.js';
import { t } from '../i18n.js';
import { registerWidget } from './registry.js';
import {
  SPEEDS,
  SPEED_DEFAULT,
  MODIFIERS,
  createTouchGestures,
  createTouchSender,
  createTypedLine,
  keyAction,
  toggleMod,
} from './touchpad-core.js';

const SPEED_KEY = 'rigdeck.touchpad.speed';
const HEARTBEAT_MS = 1000;
const MOD_LABELS = { ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', win: 'Win' };

const speedLabels = () => ({ lenta: t('Lenta'), normal: t('Normal'), rapida: t('Rápida') });

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });

function openTouchpadPanel(host) {
  host.classList.add('widget-col', 'touch-col');
  const sender = createTouchSender({
    send: (actions) => api('/widgets/touchpad', { method: 'POST', body: JSON.stringify({ actions }) }),
    onError: (error) => showToast(t(error.message), false),
    onLost: () => {
      typed.clear();
      showToast(t('O texto digitado não chegou ao PC.'), false);
    },
  });
  const gestures = createTouchGestures({ emit: sender.route });
  let mods = [];

  const pad = el('div', 'touch-pad');
  pad.setAttribute('role', 'application');
  pad.setAttribute('aria-label', t('Área de toque para mover o mouse do PC'));
  const hint = el('p', 'widget-sub touch-hint', t('Um dedo move. Toque para clicar. Dois dedos rolam. Toque duplo e segure para arrastar.'));

  let speed = localStorage.getItem(SPEED_KEY);
  if (!SPEEDS[speed]) speed = SPEED_DEFAULT;
  const speeds = el('div', 'touch-speeds');
  const speedButtons = Object.entries(speedLabels()).map(([key, label]) => {
    const btn = el('button', 'btn-ghost small', label);
    btn.type = 'button';
    btn.dataset.speed = key;
    btn.setAttribute('aria-label', t('Velocidade {nome}', { nome: label.toLowerCase() }));
    btn.onclick = () => setSpeed(key);
    return btn;
  });
  speeds.append(...speedButtons);
  const paintSpeeds = () =>
    speedButtons.forEach((btn) => {
      const on = btn.dataset.speed === speed;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
  const setSpeed = (key) => {
    speed = key;
    localStorage.setItem(SPEED_KEY, key);
    sender.setSpeed(key);
    paintSpeeds();
  };
  sender.setSpeed(speed);
  paintSpeeds();

  const bar = el('div', 'touch-buttons');
  const left = el('button', 'touch-btn', t('Esquerdo'));
  left.type = 'button';
  left.setAttribute('aria-label', t('Botão esquerdo: segure para arrastar'));
  const right = el('button', 'touch-btn', t('Direito'));
  right.type = 'button';
  right.setAttribute('aria-label', t('Botão direito: toque para clicar com o direito'));
  bar.append(left, right);

  const press = (key) => {
    const armed = mods;
    mods = [];
    flush();
    sender.route(keyAction(key, armed));
    paintMods();
  };
  const disarm = () => {
    mods = [];
    paintMods();
  };
  const typing = el('div', 'touch-typing');
  typing.hidden = true;
  const line = el('input', 'touch-line');
  line.type = 'text';
  line.placeholder = t('Digite aqui para mandar ao PC');
  line.setAttribute('aria-label', t('Texto para digitar no PC'));
  line.autocomplete = 'off';
  line.autocapitalize = 'off';
  line.spellcheck = false;
  line.setAttribute('autocorrect', 'off');
  const typed = createTypedLine(line);
  let composing = false;
  const flush = () => {
    if (typed.flush(sender.route, mods, composing)) disarm();
  };
  const enter = () => {
    press('ENTER');
    typed.clear();
  };
  line.addEventListener('compositionstart', () => {
    composing = true;
  });
  line.addEventListener('compositionend', () => {
    composing = false;
    flush();
  });
  line.addEventListener('input', flush);
  line.addEventListener('beforeinput', (e) => {
    if (e.inputType === 'deleteContentBackward' && !line.value) {
      e.preventDefault();
      press('BACKSPACE');
    }
  });
  line.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      enter();
    } else if (e.key === 'Backspace' && !line.value) {
      e.preventDefault();
      press('BACKSPACE');
    }
  });

  const keys = el('div', 'touch-keys');
  const keyList = [
    ['ESC', 'Esc'],
    ['TAB', 'Tab'],
    ['ENTER', 'Enter'],
    ['BACKSPACE', t('Apagar')],
    ['LEFT', '←', t('Seta para a esquerda')],
    ['UP', '↑', t('Seta para cima')],
    ['DOWN', '↓', t('Seta para baixo')],
    ['RIGHT', '→', t('Seta para a direita')],
  ].map(([key, label, name]) => {
    const btn = el('button', 'touch-key', label);
    btn.type = 'button';
    if (name) btn.setAttribute('aria-label', name);
    btn.addEventListener('pointerdown', (e) => e.preventDefault());
    btn.onclick = () => (key === 'ENTER' ? enter() : press(key));
    return btn;
  });
  const modButtons = MODIFIERS.map((mod) => {
    const btn = el('button', 'touch-key', MOD_LABELS[mod]);
    btn.type = 'button';
    btn.dataset.mod = mod;
    btn.addEventListener('pointerdown', (e) => e.preventDefault());
    btn.onclick = () => {
      mods = toggleMod(mods, mod);
      paintMods();
    };
    return btn;
  });
  const paintMods = () =>
    modButtons.forEach((btn) => {
      const on = mods.includes(btn.dataset.mod);
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
  keys.append(...keyList, ...modButtons);
  typing.append(line, keys);

  const keyboard = el('button', 'btn-ghost small', t('Teclado'));
  keyboard.type = 'button';
  keyboard.setAttribute('aria-expanded', 'false');
  keyboard.onclick = () => {
    const open = typing.hidden;
    typing.hidden = !open;
    keyboard.setAttribute('aria-expanded', String(open));
    if (open) line.focus();
    else {
      line.blur();
      disarm();
    }
  };
  host.append(pad, hint, speeds, bar, keyboard, typing);

  let leftDown = false;
  const pressLeft = (e) => {
    e.preventDefault();
    left.setPointerCapture(e.pointerId);
    leftDown = true;
    left.classList.add('pressing');
    sender.route({ op: 'down', button: 'left' });
  };
  const releaseLeft = () => {
    if (!leftDown) return;
    leftDown = false;
    left.classList.remove('pressing');
    sender.route({ op: 'up', button: 'left' });
  };
  left.addEventListener('pointerdown', pressLeft);
  left.addEventListener('pointerup', releaseLeft);
  left.addEventListener('pointercancel', releaseLeft);
  left.addEventListener('lostpointercapture', releaseLeft);
  right.onclick = () => sender.route({ op: 'click', button: 'right' });

  const releaseAll = () => {
    gestures.cancel();
    releaseLeft();
    sender.releaseAll();
  };
  pad.addEventListener('pointerdown', (e) => {
    pad.setPointerCapture(e.pointerId);
    gestures.down(e.pointerId, e.clientX, e.clientY);
  });
  pad.addEventListener('pointermove', (e) => gestures.move(e.pointerId, e.clientX, e.clientY));
  pad.addEventListener('pointerup', (e) => gestures.up(e.pointerId));
  pad.addEventListener('lostpointercapture', (e) => gestures.up(e.pointerId));
  pad.addEventListener('pointercancel', releaseAll);

  const onHide = () => {
    if (document.hidden) releaseAll();
  };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', releaseAll);
  const beat = setInterval(sender.beat, HEARTBEAT_MS);

  return () => {
    clearInterval(beat);
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('pagehide', releaseAll);
    releaseAll();
    host.classList.remove('widget-col', 'touch-col');
  };
}

registerWidget({
  type: 'touchpad',
  label: 'Touchpad',
  icon: '🖱️',
  category: 'Sistema',
  description: 'Controla o mouse do PC pela tela do celular',
  renderTile: (face) => {
    if (!face.firstElementChild) face.append(el('span', 'widget-value', '🖱️'), el('span', 'widget-sub', t('Touchpad')));
  },
  openPanel: openTouchpadPanel,
});
