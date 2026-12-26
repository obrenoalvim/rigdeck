import { api } from './api.js';
import { t } from './i18n.js';
import { showToast } from './toast.js';
import { createLatestSender } from './volume-sender.js';
import { openModal } from './picker.js';

const modal = document.getElementById('audio-mixer');
const channelsEl = document.getElementById('audio-channels');
const eqEl = document.getElementById('audio-eq');
const soundsEl = document.getElementById('audio-sounds');
const devicesEl = document.getElementById('audio-devices');
const APP_OUTPUT_TIP_KEY = 'rigdeck.appOutputTip';
const APP_OUTPUT_TTL = 30000;
const appOutputCache = new Map();
let renderOutputs = null;
let outputStatus = null;

let holdTimer = null;
let lastState = null;
let drawnState = '';
let meterSource = null;
let dragging = false;
let lastInput = 0;
const debounceTimers = new Map();
const meterEls = new Map();
const volumeHandlers = new Map();
const volumeSender = createLatestSender(
  (key, v) => volumeHandlers.get(key)(v),
  (e) => {
    showToast(t('Erro ajustando volume: {erro}', { erro: e.message }), false);
    redrawChannels();
  }
);
const isHolding = () => dragging || volumeSender.busy() || Date.now() - lastInput < 1000;

function debounce(key, fn, delay = 120) {
  clearTimeout(debounceTimers.get(key));
  debounceTimers.set(key, setTimeout(fn, delay));
}

function wireMuteBtn(btn, initialMuted, onToggle, label) {
  const apply = (muted) => {
    btn.classList.toggle('muted', muted);
    btn.textContent = muted ? '🔇' : '🔊';
    if (label) btn.setAttribute('aria-label', muted ? t('Desmutar {nome}', { nome: label }) : t('Mutar {nome}', { nome: label }));
  };
  let muted = initialMuted;
  apply(muted);
  btn.onclick = async () => {
    muted = !muted;
    apply(muted);
    try {
      await onToggle(muted);
    } catch (e) {
      showToast(t('Erro: {erro}', { erro: e.message }), false);
      redrawChannels();
    }
  };
}

function adjustOnWheel(el, slider, step) {
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    const min = Number(slider.min);
    const max = Number(slider.max);
    const next = Math.min(max, Math.max(min, Number(slider.value) + (e.deltaY < 0 ? step : -step)));
    if (next === Number(slider.value)) return;
    slider.value = next;
    slider.dispatchEvent(new Event('input'));
  }, { passive: false });
}

function fallbackIcon(icon = '🔊') {
  const span = document.createElement('span');
  span.className = 'audio-row-icon fallback';
  span.textContent = icon;
  return span;
}

const CHANNEL_COLORS = ['#ff8a1e', '#a855f7', '#22c55e', '#06b6d4', '#ec4899', '#eab308'];

function buildChannelStrip({ key, label, icon, iconPath, volume, muted, onVolume, onMute, color, outputPid }) {
  const strip = document.createElement('div');
  strip.className = 'channel-strip';
  strip.style.setProperty('--ch', color);

  if (iconPath) {
    const img = document.createElement('img');
    img.className = 'audio-row-icon';
    img.alt = '';
    img.src = iconPath;
    img.onerror = () => img.replaceWith(fallbackIcon(icon));
    strip.appendChild(img);
  } else {
    strip.appendChild(fallbackIcon(icon));
  }

  const labelEl = document.createElement('span');
  labelEl.className = 'channel-label';
  labelEl.textContent = label;
  labelEl.title = label;
  strip.appendChild(labelEl);
  if (outputPid) {
    strip.appendChild(buildAppOutputButton(outputPid, label));
  } else {
    const slot = document.createElement('span');
    slot.className = 'app-output-btn app-output-slot';
    slot.textContent = t('Padrão');
    slot.setAttribute('aria-hidden', 'true');
    strip.appendChild(slot);
  }

  const valEl = document.createElement('span');
  valEl.className = 'channel-val';
  valEl.textContent = `${volume}%`;

  const faderRow = document.createElement('div');
  faderRow.className = 'fader-row';

  const faderWrap = document.createElement('div');
  faderWrap.className = 'fader-wrap';
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.className = 'audio-slider vertical';
  slider.min = 0;
  slider.max = 100;
  slider.value = volume;
  slider.setAttribute('aria-label', t('Volume de {nome}', { nome: label }));
  volumeHandlers.set(key, onVolume);
  slider.addEventListener('pointerdown', () => { dragging = true; });
  const endDrag = () => { dragging = false; };
  slider.addEventListener('pointerup', endDrag);
  slider.addEventListener('pointercancel', endDrag);
  slider.addEventListener('lostpointercapture', endDrag);
  slider.addEventListener('input', () => {
    valEl.textContent = `${slider.value}%`;
    lastInput = Date.now();
    volumeSender.set(key, Number(slider.value));
  });
  faderWrap.appendChild(slider);
  adjustOnWheel(strip, slider, 2);

  const meterBar = document.createElement('div');
  meterBar.className = 'audio-meter vertical';
  const meterFill = document.createElement('span');
  meterFill.className = 'audio-meter-fill';
  meterBar.appendChild(meterFill);
  meterEls.set(key, meterFill);

  faderRow.append(faderWrap, meterBar);
  strip.appendChild(faderRow);
  strip.appendChild(valEl);

  const muteBtn = document.createElement('button');
  muteBtn.className = 'icon-btn audio-mute-btn';
  wireMuteBtn(muteBtn, muted, onMute, label);
  strip.appendChild(muteBtn);

  return strip;
}

async function refreshAudioState() {
  if (isHolding()) return;
  const revision = volumeSender.revision();
  const known = lastState;
  let state;
  try {
    state = await api('/audio');
  } catch (e) {
    showToast(t('Erro lendo áudio: {erro}', { erro: e.message }), false);
    return;
  }
  if (volumeSender.revision() === revision && lastState === known) showAudioState(state);
}

function showAudioState(state) {
  lastState = state;
  clearTimeout(holdTimer);
  if (isHolding()) {
    holdTimer = setTimeout(() => showAudioState(lastState), 300);
    return;
  }
  const next = JSON.stringify(state);
  if (next === drawnState) return;
  drawnState = next;
  drawChannels(state);
}

function redrawChannels() {
  drawnState = '';
  if (lastState) showAudioState(lastState);
}

function drawChannels(state) {
  meterEls.clear();
  channelsEl.innerHTML = '';

  channelsEl.appendChild(
    buildChannelStrip({
      key: 'master',
      label: 'MASTER',
      color: CHANNEL_COLORS[0],
      icon: '🔊',
      volume: state.master.volume,
      muted: state.master.muted,
      onVolume: (volume) => api('/audio/master', { method: 'POST', body: JSON.stringify({ volume }) }),
      onMute: (muted) => api('/audio/master', { method: 'POST', body: JSON.stringify({ muted }) }),
    })
  );

  if (state.mic.available) {
    channelsEl.appendChild(
      buildChannelStrip({
        key: 'mic',
        label: 'MIC',
        color: CHANNEL_COLORS[1],
        icon: '🎤',
        volume: state.mic.volume,
        muted: state.mic.muted,
        onVolume: (volume) => api('/audio/mic', { method: 'POST', body: JSON.stringify({ volume }) }),
        onMute: (muted) => api('/audio/mic', { method: 'POST', body: JSON.stringify({ muted }) }),
      })
    );
  }

  if (!state.sessions.length) {
    const hint = document.createElement('div');
    hint.className = 'audio-empty-hint channels-hint';
    hint.textContent = t('Nenhum app com sessão de áudio no momento.');
    channelsEl.appendChild(hint);
  } else {
    state.sessions.forEach((session, i) =>
      channelsEl.appendChild(
        buildChannelStrip({
          color: CHANNEL_COLORS[(i + 2) % CHANNEL_COLORS.length],
          key: session.pid,
          outputPid: session.pid,
          label: session.displayName || session.processName,
          icon: '🔊',
          iconPath: session.exePath ? `/api/icon?path=${encodeURIComponent(session.exePath)}` : null,
          volume: session.volume,
          muted: session.muted,
          onVolume: (volume) =>
            api(`/audio/session/${session.pid}`, { method: 'POST', body: JSON.stringify({ volume }) }),
          onMute: (muted) => api(`/audio/session/${session.pid}`, { method: 'POST', body: JSON.stringify({ muted }) }),
        })
      )
    );
  }
}


function buildEqRow(label, value, onChange, min = -12, max = 12) {
  const cell = document.createElement('div');
  cell.className = 'knob-cell';

  const knob = document.createElement('div');
  knob.className = 'knob';
  const cap = document.createElement('span');
  cap.className = 'knob-cap';

  const slider = document.createElement('input');
  slider.type = 'range';
  slider.className = 'knob-input';
  slider.min = min;
  slider.max = max;
  slider.step = 1;
  slider.value = value;
  slider.setAttribute('aria-label', label);

  const labelEl = document.createElement('span');
  labelEl.className = 'knob-label';
  labelEl.textContent = label;

  const val = document.createElement('span');
  val.className = 'knob-val';
  const fmt = (v) => `${v > 0 ? '+' : ''}${v}dB`;

  const paint = () => {
    const v = Number(slider.value);
    knob.style.setProperty('--v', (v - min) / (max - min));
    val.textContent = fmt(v);
  };
  paint();

  slider.addEventListener('input', () => {
    paint();
    debounce(`eq-${label}`, () => onChange(Number(slider.value)).catch((e) => showToast(t('Erro no EQ: {erro}', { erro: e.message }), false)));
  });

  let startY = 0;
  let startValue = 0;
  knob.addEventListener('pointerdown', (e) => {
    knob.setPointerCapture(e.pointerId);
    startY = e.clientY;
    startValue = Number(slider.value);
  });
  knob.addEventListener('pointermove', (e) => {
    if (!knob.hasPointerCapture(e.pointerId)) return;
    const next = Math.round(Math.min(max, Math.max(min, startValue + ((startY - e.clientY) / 120) * (max - min))));
    if (next === Number(slider.value)) return;
    slider.value = next;
    slider.dispatchEvent(new Event('input'));
  });
  knob.addEventListener('dblclick', () => {
    slider.value = Math.min(max, Math.max(min, 0));
    slider.dispatchEvent(new Event('input'));
  });

  adjustOnWheel(cell, slider, 1);
  knob.append(cap, slider);
  cell.append(knob, labelEl, val);
  return cell;
}

const EQ_BANDS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const EQ_LABELS = ['31', '62', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];
const RECOMMENDED_EQ = [
  { name: 'Plano', bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { name: 'Passos (FPS)', bands: [-5, -4, -2, -1, 0, 1, 3, 4, 2, 0] },
  { name: 'Graves', bands: [6, 5, 3, 1, 0, 0, 0, 0, 0, 0] },
  { name: 'Voz / Podcast', bands: [-6, -4, -2, 0, 1, 2, 3, 2, 0, -1] },
  { name: 'Música (V)', bands: [5, 4, 2, 0, -2, -1, 1, 3, 4, 4] },
];

const nameOf = (preset) => (RECOMMENDED_EQ.includes(preset) ? t(preset.name) : preset.name);

function buildGraphicEq(gains) {
  const panel = document.createElement('div');
  panel.className = 'eq-panel';
  const bandsEl = document.createElement('div');
  bandsEl.className = 'eq-bands';
  const sliders = [];
  const vals = [];
  const fmt = (v) => `${v > 0 ? '+' : ''}${v}dB`;
  const currentBands = () => sliders.map((s) => Number(s.value));
  const send = () => api('/audio/eq', { method: 'POST', body: JSON.stringify({ bands: currentBands() }) });

  const presetsEl = document.createElement('div');
  presetsEl.className = 'eq-presets';
  let presets = [];
  let chipPresets = [];

  const markActive = () => {
    const cur = currentBands();
    chipPresets.forEach(({ preset, chip }) => chip.classList.toggle('active', preset.bands.every((v, i) => v === cur[i])));
  };

  const applyPreset = (preset) => {
    sliders.forEach((s, i) => {
      s.value = preset.bands[i];
      vals[i].textContent = fmt(preset.bands[i]);
    });
    markActive();
    send().catch((e) => showToast(t('Erro no EQ: {erro}', { erro: e.message }), false));
  };

  const buildPresetChip = (preset, builtin) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'sound-chip eq-preset';

    const label = document.createElement('span');
    label.textContent = nameOf(preset);

    const del = document.createElement('span');
    del.className = 'sound-chip-del';
    del.textContent = '×';
    del.title = t('Remover');
    del.setAttribute('role', 'button');
    del.setAttribute('tabindex', '0');
    del.setAttribute('aria-label', t('Remover preset {nome}', { nome: preset.name }));
    const removePreset = async () => {
      try {
        await api(`/audio/eq/presets/${preset.id}`, { method: 'DELETE' });
      } catch (err) {
        showToast(t('Erro removendo preset: {erro}', { erro: err.message }), false);
        return;
      }
      loadPresets();
    };
    del.onclick = (e) => {
      e.stopPropagation();
      removePreset();
    };
    del.onkeydown = (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      e.stopPropagation();
      removePreset();
    };

    chip.append(label);
    if (builtin) {
      chip.classList.add('builtin');
      chip.title = t('Recomendado');
    } else {
      chip.append(del);
    }
    chip.onclick = () => applyPreset(preset);
    return chip;
  };

  const renderPresets = () => {
    presetsEl.innerHTML = '';
    chipPresets = [
      ...RECOMMENDED_EQ.map((preset) => ({ preset, chip: buildPresetChip(preset, true) })),
      ...presets.map((preset) => ({ preset, chip: buildPresetChip(preset, false) })),
    ];
    chipPresets.forEach(({ chip }) => presetsEl.appendChild(chip));
    presetSelect.innerHTML = '';
    chipPresets.forEach(({ preset }) => {
      const option = document.createElement('option');
      option.value = preset.name;
      option.textContent = nameOf(preset);
      presetSelect.appendChild(option);
    });
    markActive();
  };

  const loadPresets = async () => {
    try {
      presets = await api('/audio/eq/presets');
    } catch (e) {
      presets = [];
      renderPresets();
      showToast(t('Erro lendo presets: {erro}', { erro: e.message }), false);
      return;
    }
    renderPresets();
  };

  EQ_BANDS.forEach((_, i) => {
    const band = document.createElement('div');
    band.className = 'eq-band';

    const val = document.createElement('span');
    val.className = 'eq-val';
    val.textContent = fmt(gains[i]);
    vals.push(val);

    const faderWrap = document.createElement('div');
    faderWrap.className = 'fader-wrap eq-fader';
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.className = 'audio-slider vertical';
    slider.min = -12;
    slider.max = 12;
    slider.step = 1;
    slider.value = gains[i];
    slider.setAttribute('aria-label', t('Banda {frequencia}Hz', { frequencia: EQ_LABELS[i] }));
    slider.addEventListener('input', () => {
      val.textContent = fmt(Number(slider.value));
      markActive();
      debounce('eq', () => send().catch((e) => showToast(t('Erro no EQ: {erro}', { erro: e.message }), false)), 150);
    });
    faderWrap.addEventListener('dblclick', () => {
      slider.value = 0;
      slider.dispatchEvent(new Event('input'));
    });
    faderWrap.appendChild(slider);
    sliders.push(slider);
    adjustOnWheel(band, slider, 1);

    const freq = document.createElement('span');
    freq.className = 'eq-freq';
    freq.textContent = EQ_LABELS[i];

    band.append(val, faderWrap, freq);
    bandsEl.appendChild(band);
  });

  const resetBtn = document.createElement('button');
  resetBtn.className = 'btn-ghost small';
  resetBtn.textContent = t('ZERAR');
  resetBtn.onclick = () =>
    sliders.forEach((s) => {
      s.value = 0;
      s.dispatchEvent(new Event('input'));
    });

  const saveRow = document.createElement('div');
  saveRow.className = 'eq-save';
  const nameInput = document.createElement('input');
  nameInput.id = 'eq-preset-name';
  nameInput.placeholder = t('Nome do preset');
  nameInput.maxLength = 40;
  const saveBtn = document.createElement('button');
  saveBtn.className = 'btn-ghost small';
  saveBtn.textContent = t('SALVAR PRESET');
  const savePreset = async () => {
    const name = nameInput.value.trim();
    if (!name) {
      showToast(t('Dá um nome pro preset.'), false);
      return;
    }
    try {
      await api('/audio/eq/presets', { method: 'POST', body: JSON.stringify({ name, bands: currentBands() }) });
    } catch (e) {
      showToast(t('Erro salvando preset: {erro}', { erro: e.message }), false);
      return;
    }
    nameInput.value = '';
    loadPresets();
    showToast(t('Preset "{nome}" salvo.', { nome: name }));
  };
  saveBtn.onclick = savePreset;
  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') savePreset();
  });
  saveRow.append(nameInput, saveBtn);

  const autoEl = document.createElement('div');
  autoEl.className = 'eq-auto';
  const autoTitle = document.createElement('h4');
  autoTitle.textContent = t('Automático por jogo');
  const autoHint = document.createElement('p');
  autoHint.className = 'eq-auto-hint';
  autoHint.textContent = t('Quando o processo abrir, o preset entra sozinho. Ao fechar, volta o EQ de antes. Vale para todo o som do PC.');
  const rulesEl = document.createElement('div');
  rulesEl.className = 'eq-rules';
  const ruleAddRow = document.createElement('div');
  ruleAddRow.className = 'eq-rule-add';
  const processInput = document.createElement('input');
  processInput.id = 'eq-rule-process';
  processInput.placeholder = t('Processo, ex: cs2');
  processInput.maxLength = 60;
  const presetSelect = document.createElement('select');
  presetSelect.id = 'eq-rule-preset';
  const ruleAddBtn = document.createElement('button');
  ruleAddBtn.className = 'btn-ghost small';
  ruleAddBtn.textContent = t('ADICIONAR');
  ruleAddRow.append(processInput, presetSelect, ruleAddBtn);
  autoEl.append(autoTitle, autoHint, rulesEl, ruleAddRow);

  let rules = [];
  const buildRuleChip = (rule) => {
    const chip = document.createElement('span');
    chip.className = 'sound-chip eq-rule';

    const label = document.createElement('span');
    label.textContent = `${rule.process} → ${rule.presetName}`;

    const del = document.createElement('span');
    del.className = 'sound-chip-del';
    del.textContent = '×';
    del.title = t('Remover');
    del.setAttribute('role', 'button');
    del.setAttribute('tabindex', '0');
    del.setAttribute('aria-label', t('Remover regra {processo}', { processo: rule.process }));
    const removeRule = async () => {
      try {
        await api(`/audio/eq/rules/${rule.id}`, { method: 'DELETE' });
      } catch (err) {
        showToast(t('Erro removendo regra: {erro}', { erro: err.message }), false);
        return;
      }
      loadRules();
    };
    del.onclick = (e) => {
      e.stopPropagation();
      removeRule();
    };
    del.onkeydown = (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      e.stopPropagation();
      removeRule();
    };

    chip.append(label, del);
    return chip;
  };

  const renderRules = () => {
    rulesEl.innerHTML = '';
    if (!rules.length) {
      const empty = document.createElement('span');
      empty.className = 'eq-presets-empty';
      empty.textContent = t('Nenhuma regra');
      rulesEl.appendChild(empty);
      return;
    }
    rules.forEach((rule) => rulesEl.appendChild(buildRuleChip(rule)));
  };

  const loadRules = async () => {
    try {
      rules = await api('/audio/eq/rules');
    } catch (e) {
      rules = [];
      renderRules();
      showToast(t('Erro lendo regras: {erro}', { erro: e.message }), false);
      return;
    }
    renderRules();
  };

  const addRule = async () => {
    const processName = processInput.value.trim();
    if (!processName) {
      showToast(t('Digita o nome do processo.'), false);
      return;
    }
    const { preset } = chipPresets[presetSelect.selectedIndex];
    try {
      await api('/audio/eq/rules', {
        method: 'POST',
        body: JSON.stringify({ process: processName, presetName: preset.name, bands: preset.bands }),
      });
    } catch (e) {
      showToast(t('Erro salvando regra: {erro}', { erro: e.message }), false);
      return;
    }
    processInput.value = '';
    loadRules();
    showToast(t('Regra "{processo}" salva.', { processo: processName }));
  };
  ruleAddBtn.onclick = addRule;
  processInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') addRule();
  });

  panel.append(presetsEl, bandsEl, resetBtn, saveRow);
  document.getElementById('audio-eq-auto').replaceChildren(autoEl);
  renderPresets();
  loadPresets();
  loadRules();
  return panel;
}

function eqBadgeState(s) {
  if (!s) return { text: t('Status indisponível'), cls: 'neutral' };
  if (!s.eq.installed) return { text: t('Sem Equalizer APO'), cls: 'off' };
  return s.apoOn ? { text: t('EQ ativo'), cls: 'on' } : { text: t('EQ inativo nesta saída'), cls: 'off' };
}

function paintOutputViews() {
  const badge = document.getElementById('audio-eq-badge');
  if (badge) {
    const { text, cls } = eqBadgeState(outputStatus);
    badge.textContent = text;
    badge.className = `eq-badge ${cls}`;
  }
  const notice = document.getElementById('audio-output-notice');
  if (notice) notice.style.display = outputStatus?.apoOn !== false ? '' : 'none';
}

async function fetchOutputStatus() {
  let status;
  try {
    const [devices, eq] = await Promise.all([api('/audio/devices'), api('/audio/eq')]);
    const output = devices.render.find((d) => d.default) ?? null;
    renderOutputs = devices.render;
    status = { devices, eq, output, apoOn: Boolean(output?.apo) };
  } catch (e) {
    outputStatus = null;
    paintOutputViews();
    throw e;
  }
  outputStatus = status;
  paintOutputViews();
  return status;
}

async function outputList() {
  if (!renderOutputs) await fetchOutputStatus();
  return renderOutputs;
}

function makeButton(text, className, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = className;
  btn.textContent = text;
  btn.onclick = onClick;
  return btn;
}

function guideRow(ok, title, detail, actions = []) {
  const row = document.createElement('div');
  row.className = 'guide-step';
  const mark = document.createElement('span');
  mark.className = 'guide-mark';
  mark.textContent = ok ? '✅' : '⚠️';
  const body = document.createElement('div');
  const head = document.createElement('strong');
  head.textContent = title;
  body.append(head);
  if (detail) {
    const p = document.createElement('p');
    p.textContent = detail;
    body.append(p);
  }
  if (actions.length) {
    const bar = document.createElement('div');
    bar.className = 'guide-actions';
    bar.append(...actions);
    body.append(bar);
  }
  row.append(mark, body);
  return row;
}

async function openApoConfigurator() {
  try {
    await api('/audio/apo/open', { method: 'POST' });
  } catch (e) {
    showToast(t('Erro abrindo o configurador: {erro}', { erro: e.message }), false);
    return;
  }
  showToast(t('Aceite o aviso do Windows no PC.'));
}

async function paintGuide(container) {
  let status;
  try {
    status = await fetchOutputStatus();
  } catch (e) {
    container.replaceChildren(guideRow(false, t('Erro lendo o estado do som'), e.message));
    return;
  }
  const { eq, output, apoOn } = status;
  const name = output?.name ?? t('saída padrão');
  const rows = [];

  if (eq.installed) {
    rows.push(guideRow(true, t('1. Equalizer APO instalado')));
  } else {
    const link = document.createElement('a');
    link.className = 'btn-ghost small';
    link.href = 'https://sourceforge.net/projects/equalizerapo/';
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = t('BAIXAR');
    rows.push(guideRow(false, t('1. Equalizer APO instalado'), t('O equalizador usa o Equalizer APO, gratuito.'), [link]));
  }

  rows.push(guideRow(apoOn, t('2. Saída atual: {nome}', { nome: name }), apoOn ? t('O EQ está ativo nela.') : t('O EQ está inativo nela.')));

  if (!apoOn) {
    rows.push(
      guideRow(
        false,
        t('3. Ative o APO nessa saída'),
        t('Toque em ABRIR CONFIGURADOR, aceite o aviso do Windows no PC, marque {nome} na lista, clique em OK e reinicie se ele pedir.', { nome: name }),
        [
          makeButton(t('ABRIR CONFIGURADOR'), 'btn-solid small', openApoConfigurator),
          makeButton(t('VERIFICAR DE NOVO'), 'btn-ghost small', () => {
            paintGuide(container);
            refreshOutputViews();
          }),
        ]
      )
    );
  }

  const note = document.createElement('p');
  note.className = 'guide-note';
  note.textContent = t(
    'O equalizador vale para todo o som da saída. Para cada app ir para uma saída diferente, use o botão de saída no canal do app.'
  );
  container.replaceChildren(...rows, note);
}

function openGuide() {
  const modal = openModal(t('Como fazer o som obedecer'), t('Passos com o estado atual do seu PC.'));
  const steps = document.createElement('div');
  steps.className = 'guide-steps';
  modal.body.append(steps);
  modal.footer.append(makeButton(t('FECHAR'), 'btn-ghost', () => modal.finish(null)));
  paintGuide(steps);
}

function buildOutputNotice() {
  const notice = document.createElement('div');
  notice.className = 'output-notice';
  notice.id = 'audio-output-notice';
  const text = document.createElement('span');
  text.textContent = t('O equalizador não está ativo nesta saída.');
  notice.append(text, makeButton(t('COMO ATIVAR'), 'btn-ghost small', openGuide));
  return notice;
}

function eqBadge() {
  const badge = makeButton('', 'eq-badge', openGuide);
  badge.id = 'audio-eq-badge';
  return badge;
}

function deviceField(labelText, list, flow, extras = []) {
  const id = `audio-${flow}`;
  const field = document.createElement('div');
  field.className = 'device-field';
  const label = document.createElement('label');
  label.htmlFor = id;
  const labelSpan = document.createElement('span');
  labelSpan.className = 'device-label';
  labelSpan.textContent = labelText;
  label.append(labelSpan);
  const select = document.createElement('select');
  select.id = id;
  select.setAttribute('aria-label', labelText);
  list.forEach((d) => select.append(new Option(d.name, d.id, d.default, d.default)));
  select.onchange = () => setDefaultDevice(select.value, flow, labelText, list);
  const row = document.createElement('div');
  row.className = 'device-row';
  row.append(select, ...extras);
  field.append(label, row);
  return field;
}

async function setDefaultDevice(id, flow, labelText, list) {
  const device = list.find((d) => d.id === id);
  try {
    await api('/audio/devices/default', { method: 'POST', body: JSON.stringify({ id, flow }) });
    showToast(t('{rotulo}: {dispositivo}', { rotulo: labelText, dispositivo: device.name }));
  } catch (e) {
    showToast(t('Erro trocando {rotulo}: {erro}', { rotulo: labelText.toLowerCase(), erro: e.message }), false);
  }
  refreshOutputViews();
}

function refreshOutputViews() {
  refreshDevices();
  refreshEq();
}

async function refreshDevices() {
  let status;
  try {
    status = await fetchOutputStatus();
  } catch (e) {
    showToast(t('Erro lendo saídas: {erro}', { erro: e.message }), false);
    return;
  }
  devicesEl.replaceChildren(
    deviceField(t('Saída'), status.devices.render, 'render', [eqBadge()]),
    deviceField(t('Entrada'), status.devices.capture, 'capture')
  );
  paintOutputViews();
}

function appOutputOf(pid) {
  const hit = appOutputCache.get(pid);
  if (hit && Date.now() - hit.at < APP_OUTPUT_TTL) return hit.promise;
  const promise = api(`/audio/session/${pid}/output`).then((r) => r.deviceId);
  appOutputCache.set(pid, { promise, at: Date.now() });
  return promise;
}

async function paintAppOutput(pid, btn) {
  const deviceId = await appOutputOf(pid);
  if (!deviceId) {
    btn.textContent = t('Padrão');
    return;
  }
  const outputs = await outputList();
  btn.textContent = outputs.find((d) => d.id === deviceId)?.name ?? t('Outra saída');
}

async function setAppOutput(pid, btn, output) {
  try {
    await api(`/audio/session/${pid}/output`, { method: 'POST', body: JSON.stringify({ deviceId: output.id }) });
  } catch (e) {
    showToast(t('Erro trocando saída do app: {erro}', { erro: e.message }), false);
    return;
  }
  appOutputCache.set(pid, { promise: Promise.resolve(output.id), at: Date.now() });
  btn.textContent = output.id ? output.name : t('Padrão');
  if (!localStorage.getItem(APP_OUTPUT_TIP_KEY)) {
    localStorage.setItem(APP_OUTPUT_TIP_KEY, '1');
    showToast(t('Pode precisar reabrir o som do app para trocar.'));
  }
}

async function pickAppOutput(pid, btn, label) {
  let outputs;
  let current;
  try {
    [outputs, current] = await Promise.all([outputList(), appOutputOf(pid)]);
  } catch (e) {
    showToast(t('Erro lendo saídas: {erro}', { erro: e.message }), false);
    return;
  }
  const modal = openModal(t('Saída de {nome}', { nome: label }), t('Escolha por onde o som deste app sai.'));
  const choices = document.createElement('div');
  choices.className = 'output-choices';
  [{ id: null, name: t('Padrão do Windows') }, ...outputs].forEach((o) => {
    choices.append(
      makeButton(o.name, o.id === current ? 'btn-solid' : 'btn-ghost', () => {
        modal.finish(null);
        setAppOutput(pid, btn, o);
      })
    );
  });
  modal.body.append(choices);
  modal.footer.append(makeButton(t('CANCELAR'), 'btn-ghost', () => modal.finish(null)));
}

function buildAppOutputButton(pid, label) {
  const btn = makeButton('…', 'app-output-btn', () => pickAppOutput(pid, btn, label));
  btn.setAttribute('aria-label', t('Saída de {nome}', { nome: label }));
  paintAppOutput(pid, btn).catch(() => {
    btn.textContent = t('Indisponível');
    btn.disabled = true;
  });
  return btn;
}

async function refreshEq() {
  let status;
  try {
    status = await fetchOutputStatus();
  } catch (e) {
    eqEl.innerHTML = '';
    document.getElementById('audio-eq-auto').replaceChildren();
    const hint = document.createElement('div');
    hint.className = 'audio-empty-hint';
    hint.textContent = t('Erro lendo EQ: {erro}', { erro: e.message });
    eqEl.appendChild(hint);
    return;
  }
  const { eq } = status;

  eqEl.innerHTML = '';
  eqEl.appendChild(buildOutputNotice());
  paintOutputViews();

  if (!eq.installed) {
    document.getElementById('audio-eq-auto').replaceChildren();
    const hint = document.createElement('div');
    hint.className = 'audio-eq-hint';
    hint.textContent = t(
      'Graves e agudos precisam do Equalizer APO instalado. É um driver de áudio grátis, que usa a extensão de áudio do próprio Windows. Baixe, instale e escolha sua saída de som no assistente dele, uma vez só. O RigDeck cuida do resto.'
    );

    const actions = document.createElement('div');
    actions.className = 'editor-actions';

    const installLink = document.createElement('a');
    installLink.className = 'btn-ghost small';
    installLink.href = 'https://sourceforge.net/projects/equalizerapo/';
    installLink.target = '_blank';
    installLink.rel = 'noopener';
    installLink.textContent = t('⬇ BAIXAR EQUALIZER APO');

    const checkBtn = document.createElement('button');
    checkBtn.className = 'btn-ghost small';
    checkBtn.textContent = t('🔄 JÁ INSTALEI, VERIFICAR');
    checkBtn.onclick = refreshEq;

    actions.append(installLink, checkBtn);
    eqEl.append(hint, actions);
    return;
  }

  eqEl.appendChild(buildGraphicEq(eq.bands));
}


const voiceEl = document.getElementById('audio-voice');

const VOICE_PRESETS = [
  { key: 'none', label: 'Nenhum' },
  { key: 'femalePitch', label: 'Voz Feminina' },
  { key: 'malePitch', label: 'Voz Masculina' },
  { key: 'heliumPitch', label: 'Hélio' },
  { key: 'babyPitch', label: 'Bebê' },
  { key: 'robot', label: 'Robô' },
  { key: 'radio', label: 'Rádio' },
  { key: 'alien', label: 'Alien' },
  { key: 'mutation', label: 'Mutação' },
  { key: 'silence', label: 'Silêncio' },
];

function setVoice(body) {
  return api('/audio/voice', { method: 'POST', body: JSON.stringify(body) }).catch((e) =>
    showToast(t('Erro no efeito de voz: {erro}', { erro: e.message }), false)
  );
}

async function refreshVoice() {
  let state;
  try {
    state = await api('/audio/voice');
  } catch (e) {
    voiceEl.innerHTML = '';
    const hint = document.createElement('div');
    hint.className = 'audio-empty-hint';
    hint.textContent = t('Erro lendo voz: {erro}', { erro: e.message });
    voiceEl.appendChild(hint);
    return;
  }

  voiceEl.innerHTML = '';

  if (!state.running) {
    const hint = document.createElement('div');
    hint.className = 'audio-eq-hint';
    hint.textContent = t(
      'Precisa do Clownfish Voice Changer aberto. É grátis e muda a voz em qualquer app, como Discord e jogos. Abra uma vez e o RigDeck controla o resto.'
    );

    const actions = document.createElement('div');
    actions.className = 'editor-actions';

    const installLink = document.createElement('a');
    installLink.className = 'btn-ghost small';
    installLink.href = 'https://clownfish-translator.com/voicechanger/';
    installLink.target = '_blank';
    installLink.rel = 'noopener';
    installLink.textContent = t('⬇ BAIXAR CLOWNFISH');

    const checkBtn = document.createElement('button');
    checkBtn.className = 'btn-ghost small';
    checkBtn.textContent = t('🔄 JÁ ABRI, VERIFICAR');
    checkBtn.onclick = refreshVoice;

    actions.append(installLink, checkBtn);
    voiceEl.append(hint, actions);
    return;
  }

  const grid = document.createElement('div');
  grid.className = 'audio-sounds-grid';
  VOICE_PRESETS.forEach(({ key, label }) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'sound-chip';
    chip.textContent = `🎙 ${t(label)}`;
    chip.onclick = () => setVoice({ voice: key });
    grid.appendChild(chip);
  });
  voiceEl.appendChild(grid);

  voiceEl.appendChild(buildEqRow('PITCH', 0, (pitch) => setVoice({ voice: 'customPitch', pitch }), -15, 15));
}


function buildSoundChip(sound) {
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className = 'sound-chip';

  const label = document.createElement('span');
  label.textContent = `${sound.keybind ? '⌨️' : '🔊'} ${sound.name}`;
  if (sound.keybind) label.title = t('Aciona o Soundboard do Discord (atalho: {atalho})', { atalho: sound.keybind });

  const del = document.createElement('span');
  del.className = 'sound-chip-del';
  del.textContent = '×';
  del.title = t('Remover');
  del.setAttribute('role', 'button');
  del.setAttribute('tabindex', '0');
  del.setAttribute('aria-label', t('Remover {nome}', { nome: sound.name }));
  const removeSound = async () => {
    try {
      await api(`/sounds/${sound.id}`, { method: 'DELETE' });
      refreshSounds();
    } catch (err) {
      showToast(t('Erro removendo som: {erro}', { erro: err.message }), false);
    }
  };
  del.onclick = (e) => {
    e.stopPropagation();
    removeSound();
  };
  del.onkeydown = (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation();
    removeSound();
  };

  chip.append(label, del);
  chip.onclick = async () => {
    try {
      await api(`/sounds/${sound.id}/play`, { method: 'POST' });
    } catch (e) {
      showToast(t('Erro tocando som: {erro}', { erro: e.message }), false);
    }
  };
  return chip;
}

async function refreshSounds() {
  let sounds;
  try {
    sounds = await api('/sounds');
  } catch (e) {
    showToast(t('Erro lendo efeitos: {erro}', { erro: e.message }), false);
    return;
  }
  soundsEl.innerHTML = '';
  sounds.forEach((s) => soundsEl.appendChild(buildSoundChip(s)));
}

document.getElementById('audio-sound-add').onclick = async () => {
  const nameInput = document.getElementById('audio-sound-name');
  const pathInput = document.getElementById('audio-sound-path');
  const keybindInput = document.getElementById('audio-sound-keybind');
  const name = nameInput.value.trim();
  const path = pathInput.value.trim();
  const keybind = keybindInput.value.trim();
  if (!name || (!path && !keybind)) {
    showToast(t('Preenche nome e (caminho ou atalho) do som.'), false);
    return;
  }
  try {
    await api('/sounds', { method: 'POST', body: JSON.stringify({ name, path: path || undefined, keybind: keybind || undefined }) });
    nameInput.value = '';
    pathInput.value = '';
    keybindInput.value = '';
    refreshSounds();
  } catch (e) {
    showToast(t('Erro adicionando som: {erro}', { erro: e.message }), false);
  }
};


function updateMeter(key, peak) {
  const el = meterEls.get(key);
  if (!el) return;
  el.style.height = `${Math.min(100, Math.round(peak * 140))}%`;
}

function startMeterStream() {
  stopMeterStream();
  meterSource = new EventSource('/api/audio/meters');
  meterSource.onmessage = (e) => {
    let data;
    try {
      data = JSON.parse(e.data);
    } catch {
      return;
    }
    if (data.error) return;
    if (data.type === 'state') {
      showAudioState(data.state);
      return;
    }
    updateMeter('master', data.master || 0);
    updateMeter('mic', data.mic || 0);
    (data.sessions || []).forEach((s) => updateMeter(s.pid, s.peak));
  };
}

function stopMeterStream() {
  if (!meterSource) return;
  meterSource.close();
  meterSource = null;
}


export function preloadAudioMixer() {
  refreshAudioState();
  refreshDevices();
  refreshEq();
  refreshVoice();
  refreshSounds();
}

export function openAudioMixer() {
  modal.classList.add('open');
  refreshAudioState();
  refreshDevices();
  refreshEq();
  refreshVoice();
  refreshSounds();
  startMeterStream();
}

function closeAudioMixer() {
  modal.classList.remove('open');
  stopMeterStream();
}

const mixerTabs = [...document.querySelectorAll('.mixer-tab')];
const MIXER_TABS = ['canais', 'eq', 'auto', 'voz', 'efeitos'];

function showMixerTab(name) {
  mixerTabs.forEach((tab) => {
    const active = tab.dataset.tab === name;
    tab.setAttribute('aria-selected', String(active));
    tab.classList.toggle('active', active);
    tab.tabIndex = active ? 0 : -1;
  });
  document.querySelectorAll('.mixer-panel').forEach((panel) => {
    panel.hidden = panel.id !== `mixer-panel-${name}`;
  });
  try {
    localStorage.setItem('rigdeck.mixerTab', name);
  } catch {}
}

mixerTabs.forEach((tab, i) => {
  tab.addEventListener('click', () => showMixerTab(tab.dataset.tab));
  tab.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const step = e.key === 'ArrowRight' ? 1 : mixerTabs.length - 1;
    const next = mixerTabs[(i + step) % mixerTabs.length];
    showMixerTab(next.dataset.tab);
    next.focus();
  });
});

const savedTab = localStorage.getItem('rigdeck.mixerTab');
showMixerTab(MIXER_TABS.includes(savedTab) ? savedTab : 'canais');

document.getElementById('audio-mixer-close').onclick = closeAudioMixer;
modal.addEventListener('click', (e) => {
  if (e.target === modal) closeAudioMixer();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && modal.classList.contains('open')) closeAudioMixer();
});

document.addEventListener('visibilitychange', () => {
  if (!modal.classList.contains('open')) return;
  stopMeterStream();
  if (document.visibilityState !== 'visible') return;
  refreshAudioState();
  startMeterStream();
});
