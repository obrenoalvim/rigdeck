import { api } from './api.js';
import { t } from './i18n.js';
import { showToast } from './toast.js';
import { openAudioMixer } from './audio-mixer.js';
import { createHoldRepeat } from './hold-repeat.js';

const HOLD_ACTIONS = ['VOLUME_UP', 'VOLUME_DOWN'];

function flash(btn) {
  btn.classList.add('firing');
  setTimeout(() => btn.classList.remove('firing'), 150);
}

export function wireMediaBar() {
  const holds = [];

  document.querySelectorAll('.media-btn[data-action]').forEach((btn) => {
    const action = btn.dataset.action;

    if (HOLD_ACTIONS.includes(action)) {
      const hold = createHoldRepeat({
        send: () => {
          flash(btn);
          return api(`/media/${action}`, { method: 'POST' });
        },
        onError: (e) => showToast(t('Erro: {erro}', { erro: e.message }), false),
      });
      holds.push(hold);
      btn.onpointerdown = (e) => {
        if (e.button === 0) hold.press();
      };
      btn.onpointerup = () => hold.release();
      btn.onpointerleave = () => hold.release();
      btn.onpointercancel = () => hold.release();
      btn.oncontextmenu = (e) => e.preventDefault();
      btn.onclick = (e) => hold.click(e);
      btn.onkeydown = hold.keydown;
      return;
    }

    btn.onclick = async () => {
      flash(btn);
      try {
        await api(`/media/${action}`, { method: 'POST' });
      } catch (e) {
        showToast(t('Erro: {erro}', { erro: e.message }), false);
      }
    };
  });

  const releaseAll = () => holds.forEach((hold) => hold.release());
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseAll();
  });

  document.getElementById('open-audio-mixer').onclick = openAudioMixer;
}
