import { STEP_KEYS, OBS_ACTIONS, POWER_ACTIONS, WINDOW_ACTIONS } from './catalog.js';
import { icon } from '../icon.js';
import { t } from '../i18n.js';

export const STEP_TYPES = [
  { value: 'launch', label: 'Abrir programa ou site' },
  { value: 'key', label: 'Tecla' },
  { value: 'cmd', label: 'Comando' },
  { value: 'sound', label: 'Tocar som' },
  { value: 'text', label: 'Escrever texto' },
  { value: 'obs', label: 'OBS' },
  { value: 'power', label: 'Energia' },
  { value: 'wake', label: 'Ligar outro PC' },
  { value: 'profile', label: 'Trocar de perfil' },
  { value: 'window', label: 'Janela' },
  { value: 'close', label: 'Fechar programa' },
  { value: 'audio', label: 'Som do PC ou microfone' },
  { value: 'http', label: 'Webhook (pedido HTTP)' }
];

export function newStep(type) {
  if (type === 'launch') return { type: 'launch', target: '', processName: '', monitor: 0, fullscreen: false };
  if (type === 'close') return { type: 'close', target: '', processName: '' };
  if (type === 'audio') return { type: 'audio', target: 'master' };
  if (type === 'key') return { type: 'key', key: 'F11' };
  if (type === 'cmd') return { type: 'cmd', command: '' };
  if (type === 'sound') return { type: 'sound', path: '' };
  if (type === 'text') return { type: 'text', text: '', enter: false };
  if (type === 'power') return { type: 'power', action: 'lock' };
  if (type === 'wake') return { type: 'wake', mac: '' };
  if (type === 'profile') return { type: 'profile', profileId: '' };
  if (type === 'http') return { type: 'http', url: '', method: 'GET' };
  if (type === 'window') return { type: 'window', action: 'minimize' };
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
    label.textContent = t(STEP_TYPES.find((item) => item.value === step.type).label);
    head.appendChild(label);

    const up = document.createElement('button');
    up.type = 'button';
    up.className = 'icon-btn';
    up.append(icon('arrow-up'));
    up.setAttribute('aria-label', t('Subir passo'));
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
    down.setAttribute('aria-label', t('Descer passo'));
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
    rem.setAttribute('aria-label', t('Remover passo'));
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
      target.placeholder = t('Programa, site (https://...) ou protocolo');
      target.setAttribute('aria-label', t('Programa, site ou protocolo'));
      target.value = step.target || '';
      bind(target, 'target');

      const pick = document.createElement('button');
      pick.type = 'button';
      pick.className = 'btn-ghost small';
      pick.append(icon('search'), ' ' + t('Escolher'));
      pick.addEventListener('click', async () => {
        const chosen = await ctx.pickProgram();
        if (!chosen) return;
        const next = steps.map((s, idx) => (idx === i ? { ...s, target: chosen.target, processName: chosen.processName || '' } : s));
        onChange(next);
      });

      row(target, pick);

      const mon = document.createElement('select');
      mon.setAttribute('aria-label', t('Monitor'));
      for (let m = 0; m < ctx.monitors.length; m++) {
        const o = document.createElement('option');
        o.value = String(m);
        o.textContent = ctx.monitors[m].primary ? t('Monitor {numero} (principal)', { numero: m + 1 }) : t('Monitor {numero}', { numero: m + 1 });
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
      fsLabel.append(t('Tela cheia'));
      row(fsLabel);

      const proc = document.createElement('input');
      proc.placeholder = t('Processo da janela (opcional, ex.: Spotify)');
      proc.setAttribute('aria-label', t('Processo da janela (opcional)'));
      proc.value = step.processName || '';
      bind(proc, 'processName');
      row(proc);
    } else if (step.type === 'close') {
      const target = document.createElement('input');
      target.placeholder = t('Programa a fechar');
      target.setAttribute('aria-label', t('Programa a fechar'));
      target.value = step.target || '';
      bind(target, 'target');

      const pick = document.createElement('button');
      pick.type = 'button';
      pick.className = 'btn-ghost small';
      pick.append(icon('search'), ' ' + t('Escolher'));
      pick.addEventListener('click', async () => {
        const chosen = await ctx.pickProgram();
        if (!chosen) return;
        const next = steps.map((s, idx) => (idx === i ? { ...s, target: chosen.target, processName: chosen.processName || '' } : s));
        onChange(next);
      });
      row(target, pick);

      const proc = document.createElement('input');
      proc.placeholder = t('Nome do processo (ex.: chrome)');
      proc.setAttribute('aria-label', t('Nome do processo'));
      proc.value = step.processName || '';
      bind(proc, 'processName');
      row(proc);

      const hint = document.createElement('p');
      hint.className = 'pe-hint';
      hint.textContent = t('Pede para o programa fechar. Se houver algo não salvo, ele pergunta antes.');
      block.appendChild(hint);
    } else if (step.type === 'audio') {
      const caption = (text) => {
        const span = document.createElement('span');
        span.textContent = text;
        return span;
      };
      const tgt = document.createElement('select');
      tgt.setAttribute('aria-label', t('Alvo do som'));
      tgt.append(new Option(t('Som do PC'), 'master', false, step.target === 'master'));
      tgt.append(new Option(t('Microfone'), 'mic', false, step.target === 'mic'));
      tgt.addEventListener('change', () => {
        const next = steps.map((s, idx) => {
          if (idx !== i) return s;
          const copy = { ...s, target: tgt.value };
          delete copy.deviceId;
          delete copy.deviceName;
          return copy;
        });
        onChange(next);
      });
      row(tgt);

      const volOn = document.createElement('input');
      volOn.type = 'checkbox';
      volOn.checked = step.volume !== undefined;
      const volLabel = document.createElement('label');
      volLabel.append(volOn, t('Mudar o volume'));
      const vol = document.createElement('input');
      vol.type = 'range';
      vol.min = '0';
      vol.max = '100';
      vol.step = '1';
      vol.value = String(step.volume ?? 50);
      vol.disabled = !volOn.checked;
      vol.setAttribute('aria-label', t('Volume'));
      const volNum = document.createElement('span');
      volNum.textContent = vol.value + '%';
      vol.addEventListener('input', () => {
        volNum.textContent = vol.value + '%';
      });
      vol.addEventListener('change', () => set('volume', Number(vol.value)));
      volOn.addEventListener('change', () => set('volume', volOn.checked ? Number(vol.value) : undefined));
      row(volLabel, volNum, vol);

      const mute = document.createElement('select');
      mute.setAttribute('aria-label', t('Mudo'));
      for (const { value, label: text } of [{ value: '', label: 'Não mexer' }, { value: 'true', label: 'Silenciar' }, { value: 'false', label: 'Tirar do mudo' }]) {
        mute.append(new Option(t(text), value, false, value === String(step.muted ?? '')));
      }
      mute.addEventListener('change', () => set('muted', mute.value === '' ? undefined : mute.value === 'true'));
      row(caption(t('Mudo')), mute);

      const list = step.target === 'mic' ? ctx.audioDevices.capture : ctx.audioDevices.render;
      const dev = document.createElement('select');
      dev.setAttribute('aria-label', t('Dispositivo de som'));
      dev.append(new Option(t('Não trocar'), '', false, step.deviceId === undefined));
      for (const d of list) dev.append(new Option(d.name, d.id, false, d.id === step.deviceId));
      if (step.deviceId !== undefined && !list.some((d) => d.id === step.deviceId)) {
        dev.append(new Option(t('{nome} (desconectado)', { nome: step.deviceName || t('Dispositivo') }), step.deviceId, false, true));
      }
      dev.addEventListener('change', () => {
        const next = steps.map((s, idx) => {
          if (idx !== i) return s;
          const copy = { ...s };
          if (dev.value === '') {
            delete copy.deviceId;
            delete copy.deviceName;
          } else {
            copy.deviceId = dev.value;
            copy.deviceName = list.find((d) => d.id === dev.value).name;
          }
          return copy;
        });
        onChange(next);
      });
      row(caption(t('Dispositivo')), dev);
    } else if (step.type === 'key') {
      const sel = document.createElement('select');
      sel.setAttribute('aria-label', t('Tecla'));
      for (const { value, label: text } of STEP_KEYS) {
        const o = document.createElement('option');
        o.value = value;
        o.textContent = t(text);
        if (value === step.key) o.selected = true;
        sel.appendChild(o);
      }
      bind(sel, 'key');
      row(sel);

      const proc = document.createElement('input');
      proc.placeholder = t('Janela alvo (opcional)');
      proc.setAttribute('aria-label', t('Janela alvo (opcional)'));
      proc.value = step.processName || '';
      bind(proc, 'processName');
      row(proc);
    } else if (step.type === 'cmd') {
      const cmd = document.createElement('input');
      cmd.placeholder = t('Ex.: ipconfig /flushdns');
      cmd.setAttribute('aria-label', t('Comando'));
      cmd.value = step.command || '';
      bind(cmd, 'command');
      row(cmd);
    } else if (step.type === 'sound') {
      const snd = document.createElement('input');
      snd.placeholder = t('Arquivo .wav (ex.: {caminho})', { caminho: 'C:\\Sons\\buzina.wav' });
      snd.setAttribute('aria-label', t('Caminho do som'));
      snd.value = step.path || '';
      bind(snd, 'path');
      row(snd);
    } else if (step.type === 'text') {
      const txt = document.createElement('textarea');
      txt.className = 'pe-text';
      txt.rows = 3;
      txt.maxLength = 2000;
      txt.placeholder = t('Texto que será escrito no programa em foco');
      txt.setAttribute('aria-label', t('Texto a escrever'));
      txt.value = step.text || '';
      bind(txt, 'text');
      row(txt);

      const count = document.createElement('span');
      count.className = 'pe-text-count';
      const showCount = () => {
        count.textContent = txt.value.length + '/2000';
      };
      showCount();
      txt.addEventListener('input', showCount);

      const enterLabel = document.createElement('label');
      const enter = document.createElement('input');
      enter.type = 'checkbox';
      enter.checked = step.enter === true;
      enter.addEventListener('change', () => set('enter', enter.checked));
      enterLabel.appendChild(enter);
      enterLabel.append(t('Apertar Enter no fim'));
      row(enterLabel, count);

      const warn = document.createElement('p');
      warn.className = 'pe-text-warn';
      warn.textContent = t('O texto fica salvo sem criptografia. Não guarde senhas aqui.');
      block.appendChild(warn);
    } else if (step.type === 'power') {
      const act = document.createElement('select');
      act.setAttribute('aria-label', t('Ação de energia'));
      for (const { value, label: text } of POWER_ACTIONS) {
        const o = document.createElement('option');
        o.value = value;
        o.textContent = t(text);
        if (value === step.action) o.selected = true;
        act.appendChild(o);
      }
      bind(act, 'action');
      row(act);
    } else if (step.type === 'wake') {
      const mac = document.createElement('input');
      mac.placeholder = 'AA:BB:CC:DD:EE:FF';
      mac.setAttribute('aria-label', t('Endereço MAC do outro PC'));
      mac.value = step.mac || '';
      bind(mac, 'mac');
      row(mac);

      const hint = document.createElement('p');
      hint.className = 'pe-hint';
      hint.textContent = t('No outro PC, rode ipconfig /all e copie o "Endereço Físico" da placa de rede. O Wake-on-LAN precisa estar ligado na placa dele.');
      block.appendChild(hint);
    } else if (step.type === 'profile') {
      const prof = document.createElement('select');
      prof.setAttribute('aria-label', t('Perfil para trocar'));
      prof.append(new Option(t('Escolha um perfil'), '', false, !step.profileId));
      for (const p of ctx.profiles) prof.append(new Option(p.name, p.id, false, p.id === step.profileId));
      if (step.profileId && !ctx.profiles.some((p) => p.id === step.profileId)) {
        prof.append(new Option(t('Perfil apagado'), step.profileId, false, true));
      }
      bind(prof, 'profileId');
      row(prof);

      if (ctx.profiles.length === 1) {
        const hint = document.createElement('p');
        hint.className = 'pe-hint';
        hint.textContent = t('Só existe um perfil por enquanto. Crie outro para poder trocar.');
        block.appendChild(hint);
      }
    } else if (step.type === 'window') {
      const act = document.createElement('select');
      act.setAttribute('aria-label', t('Ação da janela'));
      for (const { value, label: text } of WINDOW_ACTIONS) {
        const o = document.createElement('option');
        o.value = value;
        o.textContent = t(text);
        if (value === step.action) o.selected = true;
        act.appendChild(o);
      }
      bind(act, 'action');
      row(act);

      const proc = document.createElement('input');
      proc.placeholder = t('Programa (vazio: janela da frente)');
      proc.setAttribute('aria-label', t('Programa a mexer (vazio é a janela da frente)'));
      proc.value = step.processName || '';
      proc.hidden = step.action === 'desktop';
      act.addEventListener('change', () => (proc.hidden = act.value === 'desktop'));
      bind(proc, 'processName');
      row(proc);
    } else if (step.type === 'obs') {
      const act = document.createElement('select');
      act.setAttribute('aria-label', t('Ação do OBS'));
      for (const { value, label: text } of OBS_ACTIONS) {
        const o = document.createElement('option');
        o.value = value;
        o.textContent = t(text);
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
        sceneIn.setAttribute('aria-label', t('Nome da cena'));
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
    } else if (step.type === 'http') {
      const url = document.createElement('input');
      url.type = 'url';
      url.inputMode = 'url';
      url.placeholder = 'https://...';
      url.setAttribute('aria-label', t('Endereço do webhook'));
      url.value = step.url || '';
      bind(url, 'url');

      const method = document.createElement('select');
      method.setAttribute('aria-label', t('Método'));
      method.append(new Option('GET', 'GET', false, step.method !== 'POST'), new Option('POST', 'POST', false, step.method === 'POST'));
      bind(method, 'method');
      row(url, method);

      if (step.method === 'POST') {
        const body = document.createElement('textarea');
        body.className = 'pe-text';
        body.rows = 3;
        body.maxLength = 2000;
        body.placeholder = t('Texto ou JSON enviado no pedido (opcional)');
        body.setAttribute('aria-label', t('Corpo do pedido'));
        body.value = step.body || '';
        bind(body, 'body');
        row(body);
      }

      const headerName = document.createElement('input');
      headerName.placeholder = t('Cabeçalho opcional, ex.: Authorization');
      headerName.setAttribute('aria-label', t('Nome do cabeçalho'));
      headerName.value = step.headerName || '';
      bind(headerName, 'headerName');
      row(headerName);

      const headerValue = document.createElement('input');
      headerValue.type = 'password';
      headerValue.autocomplete = 'off';
      headerValue.placeholder = t('Valor, ex.: Bearer seu-token');
      headerValue.setAttribute('aria-label', t('Valor do cabeçalho'));
      headerValue.value = step.headerValue || '';
      bind(headerValue, 'headerValue');

      const reveal = document.createElement('button');
      reveal.type = 'button';
      reveal.className = 'btn-ghost small';
      reveal.textContent = t('Mostrar valor');
      reveal.addEventListener('click', () => {
        const shown = headerValue.type === 'text';
        headerValue.type = shown ? 'password' : 'text';
        reveal.textContent = shown ? t('Mostrar valor') : t('Esconder valor');
      });
      row(headerValue, reveal);

      const hint = document.createElement('p');
      hint.className = 'pe-hint';
      hint.textContent = t('O pedido sai do PC, não do celular. O endereço e o valor do cabeçalho ficam salvos sem criptografia.');
      block.appendChild(hint);
    }

    const delayRow = document.createElement('div');
    delayRow.className = 'pe-row';
    const span = document.createElement('span');
    span.textContent = t('Espera antes (s)');
    delayRow.appendChild(span);
    const delay = document.createElement('input');
    delay.type = 'number';
    delay.min = '0';
    delay.step = '0.5';
    delay.placeholder = '0';
    delay.setAttribute('aria-label', t('Espera antes, em segundos'));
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
  typeSel.setAttribute('aria-label', t('Tipo do novo passo'));
  for (const { value, label: text } of STEP_TYPES) {
    const o = document.createElement('option');
    o.value = value;
    o.textContent = t(text);
    typeSel.appendChild(o);
  }
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'btn-ghost small';
  add.textContent = t('+ Adicionar passo');
  add.addEventListener('click', () => {
    onChange([...steps, newStep(typeSel.value)]);
  });
  addRow.appendChild(typeSel);
  addRow.appendChild(add);
  container.appendChild(addRow);
}
