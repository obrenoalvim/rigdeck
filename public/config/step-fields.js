import { STEP_KEYS, OBS_ACTIONS } from './catalog.js';
import { icon } from '../icon.js';

export const STEP_TYPES = [
  ['launch', 'Abrir programa ou site'],
  ['key', 'Tecla'],
  ['cmd', 'Comando'],
  ['sound', 'Tocar som'],
  ['obs', 'OBS']
];

export function newStep(type) {
  if (type === 'launch') return { type: 'launch', target: '', processName: '', monitor: 0, fullscreen: false };
  if (type === 'key') return { type: 'key', key: 'F11' };
  if (type === 'cmd') return { type: 'cmd', command: '' };
  if (type === 'sound') return { type: 'sound', path: '' };
  return { type: 'obs', action: 'scene', sceneName: '' };
}

export function renderSteps(container, steps, onChange, ctx) {
  container.textContent = '';
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const block = document.createElement('div');
    block.className = 'pe-step';

    const head = document.createElement('div');
    head.className = 'pe-step-head';
    if (steps.length > 1) {
      const num = document.createElement('span');
      num.textContent = String(i + 1);
      head.appendChild(num);
    }
    const label = document.createElement('strong');
    label.textContent = STEP_TYPES.find((t) => t[0] === step.type)[1];
    head.appendChild(label);

    const up = document.createElement('button');
    up.type = 'button';
    up.className = 'icon-btn';
    up.append(icon('arrow-up'));
    up.setAttribute('aria-label', 'Subir passo');
    up.disabled = i === 0;
    up.addEventListener('click', () => {
      const next = steps.slice();
      next[i] = next[i - 1];
      next[i - 1] = step;
      onChange(next);
    });
    head.appendChild(up);

    const down = document.createElement('button');
    down.type = 'button';
    down.className = 'icon-btn';
    down.append(icon('arrow-down'));
    down.setAttribute('aria-label', 'Descer passo');
    down.disabled = i === steps.length - 1;
    down.addEventListener('click', () => {
      const next = steps.slice();
      next[i] = next[i + 1];
      next[i + 1] = step;
      onChange(next);
    });
    head.appendChild(down);

    const rem = document.createElement('button');
    rem.type = 'button';
    rem.className = 'icon-btn';
    rem.append(icon('x'));
    rem.setAttribute('aria-label', 'Remover passo');
    rem.addEventListener('click', () => {
      const next = steps.slice();
      next.splice(i, 1);
      onChange(next);
    });
    head.appendChild(rem);
    block.appendChild(head);

    const set = (key, value) => {
      const next = steps.map((s, idx) => (idx === i ? { ...s, [key]: value } : s));
      onChange(next);
    };

    const bind = (el, key, read = (v) => v) => {
      el.addEventListener('change', () => set(key, read(el.value)));
      return el;
    };

    const row = (...els) => {
      const r = document.createElement('div');
      r.className = 'pe-row';
      for (const el of els) r.appendChild(el);
      block.appendChild(r);
      return r;
    };

    if (step.type === 'launch') {
      const target = document.createElement('input');
      target.placeholder = 'Programa, site (https://...) ou protocolo';
      target.setAttribute('aria-label', 'Programa, site ou protocolo');
      target.value = step.target || '';
      bind(target, 'target');

      const pick = document.createElement('button');
      pick.type = 'button';
      pick.className = 'btn-ghost small';
      pick.append(icon('search'), ' Escolher');
      pick.addEventListener('click', async () => {
        const chosen = await ctx.pickProgram();
        if (!chosen) return;
        const next = steps.map((s, idx) => (idx === i ? { ...s, target: chosen.target, processName: chosen.processName || '' } : s));
        onChange(next);
      });

      row(target, pick);

      const mon = document.createElement('select');
      mon.setAttribute('aria-label', 'Monitor');
      for (let m = 0; m < ctx.monitors.length; m++) {
        const o = document.createElement('option');
        o.value = String(m);
        o.textContent = 'Monitor ' + (m + 1) + (ctx.monitors[m].primary ? ' (principal)' : '');
        if (m === (step.monitor || 0)) o.selected = true;
        mon.appendChild(o);
      }
      bind(mon, 'monitor', (v) => Number(v));
      row(mon);

      const fsLabel = document.createElement('label');
      const fs = document.createElement('input');
      fs.type = 'checkbox';
      fs.checked = step.fullscreen === true;
      fs.addEventListener('change', () => set('fullscreen', fs.checked));
      fsLabel.appendChild(fs);
      fsLabel.append('Tela cheia');
      row(fsLabel);

      const proc = document.createElement('input');
      proc.placeholder = 'Processo da janela (opcional, ex.: Spotify)';
      proc.setAttribute('aria-label', 'Processo da janela (opcional)');
      proc.value = step.processName || '';
      bind(proc, 'processName');
      row(proc);
    } else if (step.type === 'key') {
      const sel = document.createElement('select');
      sel.setAttribute('aria-label', 'Tecla');
      for (const [value, text] of STEP_KEYS) {
        const o = document.createElement('option');
        o.value = value;
        o.textContent = text;
        if (value === step.key) o.selected = true;
        sel.appendChild(o);
      }
      bind(sel, 'key');
      row(sel);

      const proc = document.createElement('input');
      proc.placeholder = 'Janela alvo (opcional)';
      proc.setAttribute('aria-label', 'Janela alvo (opcional)');
      proc.value = step.processName || '';
      bind(proc, 'processName');
      row(proc);
    } else if (step.type === 'cmd') {
      const cmd = document.createElement('input');
      cmd.placeholder = 'Ex.: ipconfig /flushdns';
      cmd.setAttribute('aria-label', 'Comando');
      cmd.value = step.command || '';
      bind(cmd, 'command');
      row(cmd);
    } else if (step.type === 'sound') {
      const snd = document.createElement('input');
      snd.placeholder = 'Arquivo .wav (ex.: C:\\Sons\\buzina.wav)';
      snd.setAttribute('aria-label', 'Caminho do som');
      snd.value = step.path || '';
      bind(snd, 'path');
      row(snd);
    } else if (step.type === 'obs') {
      const act = document.createElement('select');
      act.setAttribute('aria-label', 'A\u00e7\u00e3o do OBS');
      for (const [value, text] of OBS_ACTIONS) {
        const o = document.createElement('option');
        o.value = value;
        o.textContent = text;
        if (value === step.action) o.selected = true;
        act.appendChild(o);
      }
      bind(act, 'action');
      row(act);

      if (step.action === 'scene') {
        const list = document.createElement('datalist');
        list.id = 'pe-obs-scenes-' + i;
        for (const scene of ctx.obsScenes) {
          const o = document.createElement('option');
          o.value = scene;
          list.appendChild(o);
        }
        const sceneIn = document.createElement('input');
        sceneIn.setAttribute('aria-label', 'Nome da cena');
        sceneIn.setAttribute('list', list.id);
        sceneIn.value = step.sceneName || '';
        bind(sceneIn, 'sceneName');
        row(list, sceneIn);
      } else if (step.action === 'mic-mute' || step.action === 'mic-unmute' || step.action === 'mic-toggle') {
        const mic = document.createElement('input');
        mic.placeholder = 'Mic/Aux';
        mic.setAttribute('aria-label', 'Mic/Aux');
        mic.value = step.inputName || '';
        bind(mic, 'inputName');
        row(mic);
      }
    }

    const delayRow = document.createElement('div');
    delayRow.className = 'pe-row';
    const span = document.createElement('span');
    span.textContent = 'Espera antes (s)';
    delayRow.appendChild(span);
    const delay = document.createElement('input');
    delay.type = 'number';
    delay.min = '0';
    delay.step = '0.5';
    delay.placeholder = '0';
    delay.setAttribute('aria-label', 'Espera antes, em segundos');
    delay.value = step.delayMs ? String(step.delayMs / 1000) : '';
    delay.addEventListener('change', () => {
      const next = steps.map((s, idx) => (idx === i ? { ...s } : s));
      const n = Number(delay.value);
      if (n > 0) next[i].delayMs = Math.round(n * 1000);
      else delete next[i].delayMs;
      onChange(next);
    });
    delayRow.appendChild(delay);
    block.appendChild(delayRow);

    container.appendChild(block);
  }

  const addRow = document.createElement('div');
  addRow.className = 'pe-row';
  const typeSel = document.createElement('select');
  typeSel.setAttribute('aria-label', 'Tipo do novo passo');
  for (const [value, text] of STEP_TYPES) {
    const o = document.createElement('option');
    o.value = value;
    o.textContent = text;
    typeSel.appendChild(o);
  }
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'btn-ghost small';
  add.textContent = '+ Adicionar passo';
  add.addEventListener('click', () => {
    onChange([...steps, newStep(typeSel.value)]);
  });
  addRow.appendChild(typeSel);
  addRow.appendChild(add);
  container.appendChild(addRow);
}
