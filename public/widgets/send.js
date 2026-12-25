import { api, bodyText } from '../api.js';
import { showToast } from '../toast.js';
import { t, dateLocale } from '../i18n.js';
import { registerWidget } from './registry.js';
import { FILE_MAX, SEND_MAX, isLink } from './send-core.js';
import { formatBytes } from './disk-core.js';

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });

const doneText = (mode) => {
  if (mode === 'type') return t('Texto digitado no programa em foco.');
  if (mode === 'copy') return t('Texto copiado para a área de transferência do PC.');
  return t('Link aberto no PC.');
};

function openSendPanel(host) {
  host.classList.add('widget-col');
  const area = el('textarea', 'send-text');
  area.rows = 6;
  area.maxLength = SEND_MAX;
  area.placeholder = t('Digite ou cole um texto');
  area.setAttribute('aria-label', t('Texto para enviar ao PC'));
  const count = el('span', 'widget-sub');
  const actions = el('div', 'send-actions');
  const buttons = [
    [t('ESCREVER'), 'btn-solid', t('Escrever o texto no programa em foco'), 'type'],
    [t('COPIAR'), 'btn-ghost', t('Copiar o texto para a área de transferência do PC'), 'copy'],
    [t('ABRIR LINK'), 'btn-ghost', t('Abrir o link no navegador do PC'), 'open'],
  ].map(([label, cls, aria, mode]) => {
    const btn = el('button', cls, label);
    btn.type = 'button';
    btn.setAttribute('aria-label', aria);
    btn.onclick = () => send(mode);
    return btn;
  });
  const open = buttons[2];
  const pullBtn = el('button', 'btn-ghost', t('PEGAR DO PC'));
  pullBtn.type = 'button';
  pullBtn.setAttribute('aria-label', t('Pegar o texto copiado no PC'));
  pullBtn.onclick = () => pull();
  actions.append(...buttons, pullBtn);

  const received = el('div', 'send-received');
  received.hidden = true;
  const receivedText = el('div', 'send-received-text');
  receivedText.setAttribute('role', 'textbox');
  receivedText.setAttribute('aria-readonly', 'true');
  receivedText.setAttribute('aria-multiline', 'true');
  receivedText.setAttribute('aria-label', t('Texto copiado no PC'));
  receivedText.tabIndex = 0;
  const receivedActions = el('div', 'send-actions');
  const copyReceivedBtn = el('button', 'btn-solid', t('COPIAR NO CELULAR'));
  copyReceivedBtn.type = 'button';
  copyReceivedBtn.setAttribute('aria-label', t('Copiar o texto recebido para o celular'));
  const openReceived = el('a', 'btn-ghost', t('ABRIR NO CELULAR'));
  openReceived.target = '_blank';
  openReceived.rel = 'noopener noreferrer';
  openReceived.setAttribute('aria-label', t('Abrir o link recebido no navegador do celular'));
  receivedActions.append(copyReceivedBtn, openReceived);
  received.append(receivedText, receivedActions);
  let pulled = '';

  const refresh = () => {
    count.textContent = `${area.value.length} / ${SEND_MAX}`;
    open.hidden = !isLink(area.value);
  };
  area.oninput = refresh;

  const send = async (mode) => {
    const text = area.value;
    if (!text.trim()) return showToast(t('Digite um texto antes de enviar.'), false);
    buttons.forEach((btn) => (btn.disabled = true));
    try {
      await api('/widgets/send', { method: 'POST', body: JSON.stringify({ text, mode }) });
      area.value = '';
      showToast(doneText(mode));
    } catch (e) {
      showToast(t('Erro enviando texto: {erro}', { erro: e.message }), false);
    } finally {
      buttons.forEach((btn) => (btn.disabled = false));
      refresh();
    }
  };

  const hideReceived = () => {
    pulled = '';
    receivedText.textContent = '';
    received.hidden = true;
  };

  const showReceived = (text) => {
    pulled = text;
    receivedText.textContent = text;
    const link = isLink(text);
    openReceived.hidden = !link;
    if (link) openReceived.href = text.trim();
    else openReceived.removeAttribute('href');
    received.hidden = false;
  };

  const pull = async () => {
    pullBtn.disabled = true;
    try {
      const res = await api('/widgets/clipboard', { method: 'POST' });
      if (res.protected) {
        hideReceived();
        return showToast(t('Esse texto está marcado como protegido (senha, por exemplo) e não sai do PC.'), false);
      }
      if (!res.text) {
        hideReceived();
        return showToast(t('Não há texto copiado no PC.'));
      }
      showReceived(res.text);
      if (res.truncated) showToast(t('Texto grande: vieram os primeiros {total} caracteres.', { total: SEND_MAX }));
    } catch (e) {
      showToast(t('Erro pegando texto: {erro}', { erro: e.message }), false);
    } finally {
      pullBtn.disabled = false;
    }
  };

  const copyReceived = async () => {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(pulled);
        return showToast(t('Texto copiado no celular.'));
      } catch {}
    }
    const range = document.createRange();
    range.selectNodeContents(receivedText);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    if (document.execCommand('copy')) return showToast(t('Texto copiado no celular.'));
    showToast(t('Segure o texto para copiar.'), false);
  };
  copyReceivedBtn.onclick = () => copyReceived();

  const queue = [];
  let wake = null;

  const keepAwake = async (on) => {
    if (!on) return wake?.release();
    try {
      wake = await navigator.wakeLock?.request('screen');
    } catch {}
  };

  const upload = (item) =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      item.abort = () => {
        item.cancelled = true;
        xhr.abort();
      };
      xhr.open('POST', '/api/widgets/receive');
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      xhr.setRequestHeader('X-Rigdeck-Name', encodeURIComponent(item.file.name));
      xhr.upload.onprogress = (e) => {
        if (!e.lengthComputable) return;
        item.progress = e.loaded / e.total;
        if (item.bar) item.bar.value = item.progress;
      };
      xhr.onload = () => {
        if (xhr.status === 401) location.assign('/aprovacao.html');
        let body = {};
        try {
          body = JSON.parse(xhr.responseText);
        } catch {}
        if (xhr.status >= 200 && xhr.status < 300) return resolve(body);
        reject(new Error(bodyText(body) || t('erro {status}', { status: xhr.status })));
      };
      xhr.onerror = () => reject(new Error(t('A conexão caiu no meio do envio.')));
      xhr.onabort = () => reject(new Error(''));
      xhr.send(item.file);
    });

  const render = () => {
    files.replaceChildren(...queue.map(fileRow));
  };

  const fileRow = (item) => {
    const row = el('div', 'send-file');
    const head = el('div', 'send-file-head');
    head.append(el('span', 'send-file-name', item.file.name), el('span', 'widget-sub', formatBytes(item.file.size)));
    row.append(head);
    if (item.state === 'done') {
      row.append(el('span', 'widget-sub', t('Salvo no PC como {nome}.', { nome: item.name })));
      return row;
    }
    if (item.state === 'error') row.append(el('span', 'send-file-error', item.error));
    item.bar = el('progress', 'send-file-bar');
    item.bar.max = 1;
    item.bar.value = item.progress ?? 0;
    item.bar.setAttribute('aria-label', t('Progresso do envio de {nome}', { nome: item.file.name }));
    if (item.state !== 'error') row.append(item.bar);
    const actions = el('div', 'send-actions');
    if (item.state === 'error' && !item.tooBig) {
      const retry = el('button', 'btn-ghost', t('TENTAR DE NOVO'));
      retry.type = 'button';
      retry.onclick = () => retryFile(item);
      actions.append(retry);
    }
    const cancel = el('button', 'btn-ghost', t('Cancelar'));
    cancel.type = 'button';
    cancel.onclick = () => cancelFile(item);
    actions.append(cancel);
    row.append(actions);
    return row;
  };

  const drain = async () => {
    if (queue.some((item) => item.state === 'sending')) return;
    host.dataset.busy = '1';
    keepAwake(true);
    let next;
    while ((next = queue.find((item) => item.state === 'waiting'))) {
      next.state = 'sending';
      render();
      try {
        const saved = await upload(next);
        next.state = 'done';
        next.name = saved.name;
      } catch (e) {
        if (next.cancelled) {
          const at = queue.indexOf(next);
          if (at >= 0) queue.splice(at, 1);
        } else {
          next.state = 'error';
          next.error = e.message;
        }
      }
      render();
    }
    host.dataset.busy = '';
    keepAwake(false);
  };

  const addFiles = (list) => {
    for (const file of list) {
      const tooBig = file.size > FILE_MAX;
      queue.push({ file, state: tooBig ? 'error' : 'waiting', tooBig, error: tooBig ? t('Arquivo passa do limite de 2 GB') : '', progress: 0 });
    }
    render();
    drain();
  };

  const cancelFile = (item) => {
    const at = queue.indexOf(item);
    if (item.state === 'sending') return item.abort();
    if (at >= 0) queue.splice(at, 1);
    render();
  };

  const retryFile = (item) => {
    item.state = 'waiting';
    item.error = '';
    render();
    drain();
  };

  const pick = el('input');
  pick.type = 'file';
  pick.multiple = true;
  pick.hidden = true;
  pick.onchange = () => {
    addFiles(pick.files);
    pick.value = '';
  };
  const pickBtn = el('button', 'btn-solid', t('FOTO OU ARQUIVO'));
  pickBtn.type = 'button';
  pickBtn.setAttribute('aria-label', t('Escolher fotos ou arquivos para enviar ao PC'));
  pickBtn.onclick = () => pick.click();

  const files = el('div', 'send-files');
  const openPcFolder = async (route) => {
    try {
      await api(route, { method: 'POST' });
    } catch (e) {
      showToast(t('Erro abrindo a pasta: {erro}', { erro: e.message }), false);
    }
  };
  const folderBtn = el('button', 'btn-ghost', t('ABRIR PASTA NO PC'));
  folderBtn.type = 'button';
  folderBtn.setAttribute('aria-label', t('Abrir a pasta RigDeck no PC'));
  folderBtn.onclick = () => openPcFolder('/widgets/receive/open');
  const fileActions = el('div', 'send-actions');
  fileActions.append(pickBtn, folderBtn);

  const outbox = el('div', 'send-outbox');
  const outboxTitle = el('span', 'widget-sub', t('Do PC para o celular'));
  const outboxEmpty = el('p', 'widget-sub', t('Nenhum arquivo na pasta Para o celular. Ponha ali, no PC, o que quer mandar para o celular, e atualize a lista.'));
  const outboxList = el('div', 'send-files');
  const outboxRefresh = el('button', 'btn-ghost', t('ATUALIZAR'));
  outboxRefresh.type = 'button';
  outboxRefresh.setAttribute('aria-label', t('Atualizar a lista de arquivos do PC'));
  outboxRefresh.onclick = () => loadOutbox();
  const outboxOpen = el('button', 'btn-ghost', t('ABRIR PASTA NO PC'));
  outboxOpen.type = 'button';
  outboxOpen.setAttribute('aria-label', t('Abrir a pasta Para o celular no PC'));
  outboxOpen.onclick = () => openPcFolder('/widgets/outbox/open');
  const outboxActions = el('div', 'send-actions');
  outboxActions.append(outboxRefresh, outboxOpen);

  const outboxRow = (file) => {
    const row = el('div', 'send-file');
    const head = el('div', 'send-file-head');
    const when = new Date(file.mtime).toLocaleString(dateLocale(), { dateStyle: 'short', timeStyle: 'short' });
    head.append(el('span', 'send-file-name', file.name), el('span', 'widget-sub', `${formatBytes(file.size)} · ${when}`));
    const link = el('a', 'btn-ghost', t('BAIXAR'));
    link.href = `/api/widgets/outbox/file/${encodeURIComponent(file.code)}`;
    link.download = file.name;
    link.setAttribute('aria-label', t('Baixar {nome}', { nome: file.name }));
    link.onclick = async (e) => {
      e.preventDefault();
      try {
        await api(`/widgets/outbox/check/${encodeURIComponent(file.code)}`);
      } catch (err) {
        showToast(err.message, false);
        return loadOutbox();
      }
      const download = el('a');
      download.href = link.href;
      download.download = file.name;
      download.click();
    };
    const actions = el('div', 'send-actions');
    actions.append(link);
    row.append(head, actions);
    return row;
  };

  const loadOutbox = async () => {
    try {
      const { files: found } = await api('/widgets/outbox');
      outboxList.replaceChildren(...found.map(outboxRow));
      outboxEmpty.hidden = found.length > 0;
      outboxOpen.hidden = found.length > 0;
    } catch (e) {
      showToast(t('Erro lendo a pasta do PC: {erro}', { erro: e.message }), false);
    }
  };
  outbox.append(outboxTitle, outboxEmpty, outboxList, outboxActions);

  const hasFiles = (e) => e.dataTransfer.types.includes('Files');
  const onDragOver = (e) => {
    if (hasFiles(e)) e.preventDefault();
  };
  const onDrop = (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    addFiles(e.dataTransfer.files);
  };
  host.addEventListener('dragover', onDragOver);
  host.addEventListener('drop', onDrop);

  host.append(area, count, actions, received, pick, fileActions, files, outbox);
  refresh();
  loadOutbox();
  return () => {
    host.removeEventListener('dragover', onDragOver);
    host.removeEventListener('drop', onDrop);
    for (const item of queue) if (item.state === 'sending') item.abort();
    queue.splice(0);
  };
}

registerWidget({
  type: 'send',
  label: 'Enviar para o PC',
  icon: '📤',
  category: 'Sistema',
  description: 'Digita, copia ou abre um texto no PC e pega o que está copiado nele',
  renderTile: (face) => {
    if (!face.firstElementChild) face.append(el('span', 'widget-value', '📤'), el('span', 'widget-sub', t('Enviar para o PC')));
  },
  openPanel: openSendPanel,
});
