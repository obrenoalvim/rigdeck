import { registerWidget, refreshWidgetTiles } from './registry.js';
import { api } from '../api.js';
import { showToast } from '../toast.js';
import { openModal } from '../picker.js';
import { weatherInfo, formatBps } from './weather-codes.js';

const CITY_KEY = 'rigdeck.weatherCity';
const cityName = (city) => city.split('@')[0];
const WEATHER_HOURS = 12;
const WEATHER_MS = 600000;
const NETWORK_MS = 2000;
const NOW_PLAYING_MS = 3000;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function faceParts(face) {
  if (!face.firstElementChild) face.append(el('span', 'widget-value'), el('span', 'widget-sub'));
  return { value: face.children[0], sub: face.children[1] };
}

function tileSize(face) {
  const tile = face.closest('.widget-tile');
  return tile?.dataset.shape ?? tile?.dataset.size ?? '1x1';
}

function tileExtra(face, className, wanted) {
  let node = face.querySelector(`:scope > .${className.split(' ').pop()}`);
  if (!wanted) {
    node?.remove();
    return null;
  }
  if (!node) {
    node = el('div', className);
    face.append(node);
  }
  return node;
}

function tileFaces(type) {
  return [...document.querySelectorAll(`.widget-tile[data-widget-type="${type}"] .widget-face`)];
}

let micNow = null;
let micToggles = 0;
let micPending = 0;

function paintMicFace(face, mic) {
  const { value, sub } = faceParts(face);
  face.classList.add('widget-mic');
  face.classList.toggle('on', mic.available && !mic.muted);
  face.classList.toggle('off', mic.available && mic.muted);
  setText(value, mic.available && mic.muted ? '🔇' : '🎙️');
  setText(sub, !mic.available ? 'Sem microfone' : mic.muted ? 'Mudo' : 'Ligado');
}

function paintAllMic() {
  if (!micNow) return;
  for (const face of tileFaces('mic')) paintMicFace(face, micNow);
}

async function toggleMic() {
  const prev = micNow;
  if (!prev?.available) return;
  micToggles++;
  micPending++;
  micNow = { ...prev, muted: !prev.muted };
  paintAllMic();
  try {
    await api('/audio/mic', { method: 'POST', body: JSON.stringify({ muted: micNow.muted }) });
  } catch (e) {
    if (micPending === 1) micNow = prev;
    paintAllMic();
    showToast(`Erro no microfone: ${e.message}`, false);
  } finally {
    micPending--;
  }
}

registerWidget({
  type: 'mic',
  label: 'Microfone',
  icon: '🎙️',
  category: 'Sistema',
  description: 'Liga e desliga o mudo do microfone num toque',
  poll: {
    ms: 1500,
    fetch: async () => {
      const started = micToggles;
      const { mic } = await api('/audio');
      if (!micPending && started === micToggles) micNow = mic;
      return micNow;
    },
  },
  renderTile: (face) => {
    if (micNow) paintMicFace(face, micNow);
  },
  onTap: toggleMic,
});

function askCity(current) {
  const modal = openModal('Clima', 'Cidade para a previsão.');
  const input = el('input', 'picker-search');
  input.type = 'text';
  input.placeholder = 'Ex: São Paulo';
  input.setAttribute('aria-label', 'Cidade');
  const saved = current || localStorage.getItem(CITY_KEY) || '';
  input.value = cityName(saved);
  let chosen = saved.includes('@') ? saved : null;
  const list = el('div', 'trigger-suggestions');
  list.hidden = true;
  const picker = el('div', 'trigger-picker');
  picker.append(input, list);
  let timer = null;
  let seq = 0;
  input.oninput = () => {
    chosen = null;
    clearTimeout(timer);
    const mine = ++seq;
    timer = setTimeout(async () => {
      const q = input.value.trim();
      const found = q.length < 2 ? [] : await api(`/widgets/weather/cities?q=${encodeURIComponent(q)}`).catch(() => []);
      if (mine !== seq) return;
      list.replaceChildren(
        ...found.map((c) => {
          const row = el('button', 'trigger-suggestion', c.label);
          row.type = 'button';
          row.onclick = () => {
            chosen = c.value;
            input.value = c.label;
            list.hidden = true;
          };
          return row;
        })
      );
      list.hidden = !found.length;
    }, 300);
  };
  const cancel = el('button', 'btn-ghost', 'CANCELAR');
  cancel.type = 'button';
  cancel.onclick = () => modal.finish(null);
  const ok = el('button', 'btn-solid', current ? 'SALVAR' : 'ADICIONAR');
  ok.type = 'button';
  const submit = () => {
    const city = chosen ?? input.value.trim();
    if (city) localStorage.setItem(CITY_KEY, city);
    modal.finish(city || null);
  };
  ok.onclick = submit;
  input.onkeydown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    submit();
  };
  modal.body.append(picker);
  modal.footer.append(cancel, ok);
  input.focus();
  return modal.result;
}

const weatherPath = (city) => `/widgets/weather?city=${encodeURIComponent(city)}`;
const weatherByCity = new Map();
const weatherLoading = new Set();

function hourItem(h) {
  const item = el('div', 'weather-hour');
  item.append(
    el('span', 'weather-hour-time', hourLabel(h.time)),
    el('span', 'weather-hour-icon', weatherInfo(h.code, isDayAt(h.time)).emoji),
    el('span', 'weather-hour-temp', `${Math.round(h.temp)}°`)
  );
  return item;
}

function tomorrowText(next) {
  return `Amanhã: ${Math.round(next.max)}° / ${Math.round(next.min)}° ${weatherInfo(next.code).emoji}`;
}

function paintWeatherTile(face, weather) {
  const { value, sub } = faceParts(face);
  setText(sub, cityName(face.dataset.city));
  const size = tileSize(face);
  const strip = tileExtra(face, 'weather-hours tile-hours', Boolean(weather) && size !== '1x1');
  const tomorrow = tileExtra(face, 'widget-sub tile-tomorrow', Boolean(weather) && size === '2x2');
  if (!weather) return setText(value, 'Sem dados');
  setText(value, `${Math.round(weather.current.temp)}° ${weatherInfo(weather.current.code, weather.current.isDay).emoji}`);
  strip?.replaceChildren(...weather.hours.slice(0, size === '2x2' ? 6 : 4).map(hourItem));
  if (tomorrow) setText(tomorrow, tomorrowText(weather.tomorrow));
}

function paintWeatherFaces(city) {
  for (const face of tileFaces('weather')) {
    if (face.dataset.city === city) paintWeatherTile(face, weatherByCity.get(city));
  }
}

async function loadWeather(city) {
  if (weatherLoading.has(city)) return;
  weatherLoading.add(city);
  try {
    weatherByCity.set(city, await api(weatherPath(city)));
  } catch {
    weatherByCity.set(city, null);
  } finally {
    weatherLoading.delete(city);
  }
  paintWeatherFaces(city);
}

function hourLabel(time) {
  return time.slice(-5);
}

function isDayAt(time) {
  const hour = Number(time.slice(-5, -3));
  return hour >= 6 && hour < 18;
}

function openWeatherPanel(host, preset) {
  host.classList.add('widget-col');
  const city = preset.widget?.options?.city ?? '';
  const current = el('div', 'widget-big');
  const strip = el('div', 'weather-hours');
  const tomorrow = el('div', 'widget-sub');
  host.append(current, strip, tomorrow);

  const show = (weather) => {
    if (!weather) {
      current.textContent = 'Sem dados';
      strip.replaceChildren();
      tomorrow.textContent = '';
      return;
    }
    current.textContent = `${Math.round(weather.current.temp)}° ${weatherInfo(weather.current.code, weather.current.isDay).emoji}`;
    strip.replaceChildren(...weather.hours.slice(0, WEATHER_HOURS).map(hourItem));
    tomorrow.textContent = tomorrowText(weather.tomorrow);
  };

  const change = el('button', 'btn-ghost small', 'TROCAR CIDADE');
  change.type = 'button';
  change.onclick = async () => {
    const next = await askCity(city);
    if (next === null) return;
    try {
      const widget = { ...preset.widget, options: { ...preset.widget.options, city: next } };
      await api(`/presets/${preset.id}`, { method: 'PUT', body: JSON.stringify({ widget }) });
      preset.widget = widget;
      localStorage.setItem(CITY_KEY, next);
      refreshWidgetTiles();
      host.replaceChildren();
      openWeatherPanel(host, preset);
      showToast(`Cidade trocada para ${cityName(next)}.`);
    } catch (e) {
      showToast(`Erro trocando cidade: ${e.message}`, false);
    }
  };
  host.append(change);

  api(weatherPath(city)).then(show, () => show(null));
}

registerWidget({
  type: 'weather',
  label: 'Clima',
  icon: '🌤️',
  category: 'Dia a dia',
  description: 'Temperatura e próximas horas',
  onAdd: async () => {
    const city = await askCity();
    return city === null ? null : { city };
  },
  poll: {
    ms: WEATHER_MS,
    fetch: () => {
      const cities = new Set(tileFaces('weather').map((face) => face.dataset.city).filter(Boolean));
      return Promise.all([...cities].map(loadWeather));
    },
  },
  renderTile: (face, _data, preset) => {
    const city = preset.widget?.options?.city ?? '';
    face.dataset.city = city;
    if (weatherByCity.has(city)) paintWeatherTile(face, weatherByCity.get(city));
    else loadWeather(city);
  },
  openPanel: openWeatherPanel,
});

function wifiText(net) {
  if (net.ssid == null) return 'Cabo';
  return [net.ssid, net.signal != null && `${net.signal}%`].filter(Boolean).join(' · ');
}

function paintNetwork(face, net) {
  const { value, sub } = faceParts(face);
  setText(value, `↓ ${formatBps(net.downBps)}`);
  setText(sub, `↑ ${formatBps(net.upBps)}`);
  const wifi = tileExtra(face, 'widget-sub tile-wifi', tileSize(face) !== '1x1');
  if (wifi) setText(wifi, wifiText(net));
}

function openNetworkPanel(host) {
  host.classList.add('widget-col');
  const down = el('div', 'widget-big');
  const up = el('div', 'widget-big');
  const wifi = el('div', 'widget-sub');
  host.append(down, up, wifi);

  const show = (net) => {
    setText(down, `↓ ${formatBps(net.downBps)}`);
    setText(up, `↑ ${formatBps(net.upBps)}`);
    setText(wifi, wifiText(net));
  };
  const refresh = () => {
    if (document.hidden) return;
    api('/widgets/network').then(show, () => setText(wifi, 'Sem dados'));
  };

  refresh();
  const timer = setInterval(refresh, NETWORK_MS);
  return () => clearInterval(timer);
}

registerWidget({
  type: 'network',
  label: 'Rede',
  icon: '📶',
  category: 'Sistema',
  description: 'Velocidade de download e upload',
  poll: { ms: NETWORK_MS, fetch: () => api('/widgets/network') },
  renderTile: (face, net) => {
    if (net) paintNetwork(face, net);
  },
  openPanel: openNetworkPanel,
});

function setCover(img, np) {
  const key = np?.title ? `${np.title}|${np.artist ?? ''}` : '';
  if (img.dataset.key === key) return;
  img.dataset.key = key;
  img.hidden = !key;
  if (key) img.src = `/api/media/cover?t=${encodeURIComponent(key)}`;
}

function coverImg(className) {
  const img = el('img', className);
  img.alt = '';
  img.onerror = () => {
    img.hidden = true;
  };
  return img;
}

function paintMusic(face, np) {
  face.classList.add('widget-music');
  if (!face.firstElementChild) face.append(coverImg('music-tile-cover'), el('span', 'music-tile-title'));
  const [img, title] = face.children;
  setCover(img, np);
  setText(title, np?.title || 'Nada tocando');
  const artist = tileExtra(face, 'widget-sub tile-artist', tileSize(face) !== '1x1');
  if (artist) setText(artist, np?.title ? (np.artist ?? '') : '');
}

function openMusicPanel(host) {
  host.classList.add('widget-col');
  const cover = coverImg('music-cover');
  const title = el('div', 'music-panel-title');
  const artist = el('div', 'widget-sub');
  const fill = el('span', 'music-progress-fill');
  const progress = el('div', 'music-progress');
  progress.append(fill);
  const prev = el('button', 'btn-ghost icon-only', '⏮');
  prev.type = 'button';
  prev.setAttribute('aria-label', 'Faixa anterior');
  const toggle = el('button', 'btn-solid icon-only', '⏯');
  toggle.type = 'button';
  toggle.setAttribute('aria-label', 'Play/Pause');
  const next = el('button', 'btn-ghost icon-only', '⏭');
  next.type = 'button';
  next.setAttribute('aria-label', 'Próxima faixa');
  const controls = el('div', 'widget-actions');
  controls.append(prev, toggle, next);
  host.append(cover, title, artist, progress, controls);

  let np = null;
  let polledAt = 0;
  let raf = 0;

  const position = () => np.position + (np.playing ? (Date.now() - polledAt) / 1000 : 0);

  const frame = () => {
    const ratio = np?.duration > 0 ? Math.min(1, position() / np.duration) : 0;
    fill.style.width = `${ratio * 100}%`;
    raf = requestAnimationFrame(frame);
  };

  const paint = (data) => {
    np = data;
    polledAt = Date.now();
    setCover(cover, np);
    setText(title, np?.title || 'Nada tocando');
    setText(artist, np?.title ? (np.artist ?? '') : '');
  };
  const refresh = () => {
    if (document.hidden) return;
    api('/media/now-playing').then(paint, () => setText(title, 'Sem dados'));
  };
  const act = async (action) => {
    try {
      await api(`/media/${action}`, { method: 'POST' });
      setTimeout(refresh, 300);
    } catch (e) {
      showToast(`Erro: ${e.message}`, false);
    }
  };
  prev.onclick = () => act('PREV');
  toggle.onclick = () => act('PLAY_PAUSE');
  next.onclick = () => act('NEXT');

  refresh();
  const timer = setInterval(refresh, NOW_PLAYING_MS);
  raf = requestAnimationFrame(frame);
  return () => {
    clearInterval(timer);
    cancelAnimationFrame(raf);
  };
}

registerWidget({
  type: 'music',
  label: 'Música',
  icon: '🎵',
  category: 'Dia a dia',
  description: 'O que está tocando, com capa',
  poll: { ms: NOW_PLAYING_MS, fetch: () => api('/media/now-playing') },
  renderTile: (face, np) => paintMusic(face, np),
  openPanel: openMusicPanel,
});

let outputNow = null;

function paintOutputFace(face, devices) {
  const { value, sub } = faceParts(face);
  const output = devices.render.find((d) => d.default);
  if (!output) return setText(value, 'Sem saída');
  setText(value, output.name.split(' (')[0]);
  setText(sub, output.apo ? 'EQ ativo' : 'EQ inativo');
}

function paintAllOutput() {
  if (!outputNow) return;
  for (const face of tileFaces('output')) paintOutputFace(face, outputNow);
}

async function setDefaultOutput(id, name) {
  try {
    await api('/audio/devices/default', { method: 'POST', body: JSON.stringify({ id, flow: 'render' }) });
    outputNow = await api('/audio/devices');
  } catch (e) {
    showToast(`Erro trocando saída: ${e.message}`, false);
    return false;
  }
  paintAllOutput();
  showToast(`Saída: ${name}`);
  return true;
}

function openOutputPanel(host) {
  host.classList.add('widget-col');
  const choices = el('div', 'output-choices');
  host.append(choices);

  const paintChoices = (devices) => {
    choices.replaceChildren(
      ...devices.render.map((d) => {
        const btn = el('button', d.default ? 'btn-solid' : 'btn-ghost', d.name);
        btn.type = 'button';
        btn.setAttribute('aria-pressed', String(d.default));
        btn.onclick = async () => {
          if (await setDefaultOutput(d.id, d.name)) paintChoices(outputNow);
        };
        return btn;
      })
    );
  };
  api('/audio/devices').then(paintChoices, () => showToast('Erro lendo saídas', false));
}

registerWidget({
  type: 'output',
  label: 'Saída de som',
  icon: '🔈',
  category: 'Sistema',
  description: 'Troca entre fone e caixa num toque',
  poll: {
    ms: 5000,
    fetch: async () => {
      outputNow = await api('/audio/devices');
      return outputNow;
    },
  },
  renderTile: (face) => {
    if (outputNow) paintOutputFace(face, outputNow);
  },
  openPanel: openOutputPanel,
});
