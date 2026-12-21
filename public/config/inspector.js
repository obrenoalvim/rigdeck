import { describePreset } from './catalog.js';
import { buildKeyFace } from './canvas.js';
import { renderSteps } from './step-fields.js';
import { icon } from '../icon.js';

let lastVariant = 'single';
let lastId = null;
let moreOpen = false;

function segButton(root, label, value, active, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn-ghost small';
  btn.textContent = label;
  if (value === active) {
    btn.classList.add('active');
    btn.setAttribute('aria-pressed', 'true');
  }
  btn.addEventListener('click', () => onClick(value));
  root.appendChild(btn);
  return btn;
}

export function renderInspector(root, preset, ctx) {
  root.replaceChildren();
  if (!preset) {
    const empty = document.createElement('p');
    empty.className = 'pe-inspector-empty';
    empty.textContent = 'Escolha uma tecla para editar, ou adicione uma ação.';
    root.appendChild(empty);
    return;
  }
  if (lastId !== preset.id) {
    lastId = preset.id;
    lastVariant = 'single';
  }

  const head = document.createElement('div');
  head.className = 'pe-insp-head';

  const preview = buildKeyFace(preset);
  preview.classList.add('pe-insp-preview');
  head.appendChild(preview);

  const headtext = document.createElement('div');
  headtext.className = 'pe-insp-headtext';

  const nameIn = document.createElement('input');
  nameIn.setAttribute('aria-label', 'Título');
  nameIn.style.width = '100%';
  nameIn.value = preset.name;
  nameIn.addEventListener('change', () => ctx.save({ name: nameIn.value.trim() || preset.name }));
  headtext.appendChild(nameIn);

  const sub = document.createElement('div');
  sub.className = 'pe-insp-sub';
  sub.textContent = describePreset(preset);
  headtext.appendChild(sub);

  head.appendChild(headtext);

  const moveBtn = (name, label, delta, enabled) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'icon-btn';
    btn.append(icon(name));
    btn.setAttribute('aria-label', label);
    btn.disabled = !enabled;
    btn.addEventListener('click', () => ctx.shift(delta));
    return btn;
  };
  head.appendChild(moveBtn('arrow-left', 'Mover para a esquerda', -1, ctx.canShiftLeft));
  head.appendChild(moveBtn('arrow-right', 'Mover para a direita', 1, ctx.canShiftRight));

  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'icon-btn pe-danger';
  del.append(icon('trash-2'));
  del.setAttribute('aria-label', 'Apagar tecla');
  del.addEventListener('click', () => ctx.remove());
  head.appendChild(del);

  root.appendChild(head);

  const secA = document.createElement('div');
  secA.className = 'pe-section';
  const titleA = document.createElement('h3');
  titleA.className = 'pe-section-title';
  titleA.textContent = 'Aparência';
  secA.appendChild(titleA);

  const row1 = document.createElement('div');
  row1.className = 'pe-row';

  const iconIn = document.createElement('input');
  iconIn.placeholder = 'Emoji';
  iconIn.maxLength = '8';
  iconIn.setAttribute('aria-label', 'Ícone emoji');
  iconIn.value = preset.icon || '';
  iconIn.addEventListener('change', () => ctx.save({ icon: iconIn.value.trim() }));
  row1.appendChild(iconIn);

  const imgLabel = document.createElement('label');
  imgLabel.className = 'btn-ghost small';
  imgLabel.append(icon('image'), ' Imagem');
  const fileIn = document.createElement('input');
  fileIn.type = 'file';
  fileIn.accept = 'image/*';
  fileIn.hidden = true;
  fileIn.addEventListener('change', async () => {
    const file = fileIn.files && fileIn.files[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 128;
      const ctx2d = canvas.getContext('2d');
      let w = 128;
      let h = 128;
      if (img.width > img.height) {
        h = Math.round((img.height * 128) / img.width);
      } else if (img.height > img.width) {
        w = Math.round((img.width * 128) / img.height);
      }
      ctx2d.drawImage(img, (128 - w) / 2, (128 - h) / 2, w, h);
      URL.revokeObjectURL(url);
      ctx.save({ iconImage: canvas.toDataURL('image/png') });
    };
    img.src = url;
  });
  imgLabel.appendChild(fileIn);
  row1.appendChild(imgLabel);

  if (preset.iconImage) {
    const clearImg = document.createElement('button');
    clearImg.type = 'button';
    clearImg.className = 'btn-ghost small';
    clearImg.textContent = 'Tirar imagem';
    clearImg.addEventListener('click', () => ctx.save({ iconImage: null }));
    row1.appendChild(clearImg);
  }

  secA.appendChild(row1);

  const row2 = document.createElement('div');
  row2.className = 'pe-row';

  const bgLabel = document.createElement('label');
  const bgCheck = document.createElement('input');
  bgCheck.type = 'checkbox';
  bgCheck.checked = !!preset.bgColor;
  bgLabel.appendChild(bgCheck);
  bgLabel.append('Cor de fundo');
  row2.appendChild(bgLabel);

  const colorIn = document.createElement('input');
  colorIn.type = 'color';
  colorIn.value = preset.bgColor || '#4ea1ff';
  colorIn.addEventListener('change', () => {
    bgCheck.checked = true;
    ctx.save({ bgColor: colorIn.value });
  });
  bgCheck.addEventListener('change', () => {
    ctx.save({ bgColor: bgCheck.checked ? colorIn.value : null });
  });
  row2.appendChild(colorIn);

  secA.appendChild(row2);

  const row3 = document.createElement('div');
  row3.className = 'pe-row';

  const titleLabel = document.createElement('span');
  titleLabel.textContent = 'Título';
  row3.appendChild(titleLabel);

  const seg = document.createElement('div');
  seg.className = 'pe-seg';
  const curPos = preset.titlePos || 'bottom';
  segButton(seg, 'Embaixo', 'bottom', curPos, (value) => ctx.save({ titlePos: value }));
  segButton(seg, 'Em cima', 'top', curPos, (value) => ctx.save({ titlePos: value }));
  segButton(seg, 'Oculto', 'hidden', curPos, (value) => ctx.save({ titlePos: value }));
  row3.appendChild(seg);

  secA.appendChild(row3);
  if (preset.kind !== 'widget') root.appendChild(secA);

  const secB = document.createElement('div');
  secB.className = 'pe-section';
  const titleB = document.createElement('h3');
  titleB.className = 'pe-section-title';
  titleB.textContent = 'Ação';
  secB.appendChild(titleB);

  if (preset.kind === 'folder') {
    const hint = document.createElement('p');
    hint.className = 'pe-hint';
    hint.textContent = 'Pasta. Toque duas vezes na tecla para entrar.';
    secB.appendChild(hint);
    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'btn-solid';
    openBtn.textContent = 'Abrir pasta';
    openBtn.addEventListener('click', () => ctx.openFolder(preset.id));
    secB.appendChild(openBtn);
  } else if (preset.kind === 'fs-folder') {
    const fsRow = document.createElement('div');
    fsRow.className = 'pe-row';
    const pathIn = document.createElement('input');
    pathIn.type = 'text';
    pathIn.readOnly = true;
    pathIn.value = preset.path || '';
    fsRow.appendChild(pathIn);
    const chgBtn = document.createElement('button');
    chgBtn.type = 'button';
    chgBtn.className = 'btn-ghost small';
    chgBtn.textContent = 'Trocar pasta';
    chgBtn.addEventListener('click', async () => {
      const p = await ctx.chooseFolder();
      if (p) ctx.save({ path: p });
    });
    fsRow.appendChild(chgBtn);
    secB.appendChild(fsRow);
  } else if (preset.kind === 'widget') {
    const hint = document.createElement('p');
    hint.className = 'pe-hint';
    hint.textContent = describePreset(preset) + '. Configure no próprio deck.';
    secB.appendChild(hint);
    const sizeRow = document.createElement('div');
    sizeRow.className = 'pe-row';
    const sizeLabel = document.createElement('span');
    sizeLabel.textContent = 'Tamanho';
    sizeRow.appendChild(sizeLabel);
    const sizeSeg = document.createElement('div');
    sizeSeg.className = 'pe-seg';
    const curSize = preset.size || '1x1';
    segButton(sizeSeg, 'Pequeno', '1x1', curSize, (value) => ctx.save({ size: value }));
    segButton(sizeSeg, 'Largo', '2x1', curSize, (value) => ctx.save({ size: value }));
    segButton(sizeSeg, 'Grande', '2x2', curSize, (value) => ctx.save({ size: value }));
    sizeRow.appendChild(sizeSeg);
    secB.appendChild(sizeRow);
  } else {
    const variantSeg = document.createElement('div');
    variantSeg.className = 'pe-seg';
    segButton(variantSeg, 'Toque', 'single', lastVariant, (value) => {
      lastVariant = value;
      renderInspector(root, preset, ctx);
    });
    segButton(variantSeg, 'Toque duplo', 'double', lastVariant, (value) => {
      lastVariant = value;
      renderInspector(root, preset, ctx);
    });
    secB.appendChild(variantSeg);

    const stepsBox = document.createElement('div');
    const steps = lastVariant === 'double' ? (preset.doubleSteps || []) : (preset.steps || []);
    renderSteps(stepsBox, steps, (next) => {
      ctx.save(lastVariant === 'double' ? { doubleSteps: next } : { steps: next });
      const url = next[0]?.type === 'launch' ? next[0].target : '';
      if (preset.name === 'Site' && /^https?:\/\/[^/]+\.[^/]+/i.test(url ?? '')) {
        ctx.linkTitle(url).then((title) => {
          if (title && preset.name === 'Site') ctx.save({ name: title.slice(0, 30) });
        });
      }
    }, ctx);
    secB.appendChild(stepsBox);

    const holdHint = document.createElement('p');
    holdHint.className = 'pe-hint';
    holdHint.textContent = 'Segurar a tecla no deck fecha o que ela abriu.';
    secB.appendChild(holdHint);
  }

  root.appendChild(secB);

  if (preset.kind === 'launcher' || preset.kind === 'folder') {
    const more = document.createElement('details');
    more.className = 'pe-more';
    more.open = moreOpen;
    more.addEventListener('toggle', () => (moreOpen = more.open));
    const summary = document.createElement('summary');
    summary.textContent = 'Mais opções';
    more.appendChild(summary);

    if (preset.kind === 'launcher') {
      const stateRow = document.createElement('div');
      stateRow.className = 'pe-row';

      const stateSel = document.createElement('select');
      stateSel.setAttribute('aria-label', 'Estado da tecla');
      const states = [
        ['', 'Sem estado'],
        ['obs-mic', 'OBS: mic mudo'],
        ['obs-record', 'OBS: gravando'],
        ['obs-stream', 'OBS: ao vivo'],
        ['mic-muted', 'Microfone mudo (Windows)'],
        ['master-muted', 'Som mudo (Windows)']
      ];
      for (const [value, text] of states) {
        const o = document.createElement('option');
        o.value = value;
        o.textContent = text;
        if (value === preset.stateSource) o.selected = true;
        stateSel.appendChild(o);
      }
      stateRow.appendChild(stateSel);

      const iconOnIn = document.createElement('input');
      iconOnIn.maxLength = '8';
      iconOnIn.placeholder = 'Ícone ligado';
      iconOnIn.setAttribute('aria-label', 'Ícone quando ligado');
      iconOnIn.value = preset.iconOn || '';
      iconOnIn.disabled = !preset.stateSource;
      iconOnIn.addEventListener('change', () => {
        const state = stateSel.value || null;
        ctx.save({ stateSource: state, iconOn: state ? iconOnIn.value.trim() : null, colorOn: state ? colorOnIn.value : null });
      });
      stateRow.appendChild(iconOnIn);

      const colorOnIn = document.createElement('input');
      colorOnIn.type = 'color';
      colorOnIn.setAttribute('aria-label', 'Cor quando ligado');
      colorOnIn.value = preset.colorOn || '#ff4d4d';
      colorOnIn.disabled = !preset.stateSource;
      colorOnIn.addEventListener('change', () => {
        const state = stateSel.value || null;
        ctx.save({ stateSource: state, iconOn: state ? iconOnIn.value.trim() : null, colorOn: state ? colorOnIn.value : null });
      });
      stateRow.appendChild(colorOnIn);

      stateSel.addEventListener('change', () => {
        const state = stateSel.value || null;
        iconOnIn.disabled = !state;
        colorOnIn.disabled = !state;
        ctx.save({ stateSource: state, iconOn: state ? iconOnIn.value.trim() : null, colorOn: state ? colorOnIn.value : null });
      });

      more.appendChild(stateRow);
    }

    const liveRow = document.createElement('div');
    liveRow.className = 'pe-row';
    const liveSel = document.createElement('select');
    liveSel.setAttribute('aria-label', 'Valor ao vivo');
    const lives = [
      ['', 'Nenhum'],
      ['cpu', 'CPU %'],
      ['ram', 'RAM %'],
      ['disk', 'Disco livre'],
      ['clock', 'Relógio']
    ];
    for (const [value, text] of lives) {
      const o = document.createElement('option');
      o.value = value;
      o.textContent = text;
      if (value === preset.liveSource) o.selected = true;
      liveSel.appendChild(o);
    }
    liveSel.addEventListener('change', () => ctx.save({ liveSource: liveSel.value || null }));
    liveRow.appendChild(liveSel);
    more.appendChild(liveRow);

    if (preset.kind === 'folder') {
      const trigRow = document.createElement('div');
      trigRow.className = 'pe-row';
      const trigIn = document.createElement('input');
      trigIn.placeholder = 'Abrir sozinha com: processos separados por vírgula, ex.: cs2';
      trigIn.setAttribute('aria-label', 'Abrir sozinha quando eu abrir');
      trigIn.value = preset.triggerProcess || '';
      trigIn.addEventListener('change', () => ctx.save({ triggerProcess: trigIn.value.trim() || null }));
      trigRow.appendChild(trigIn);
      more.appendChild(trigRow);
    }

    root.appendChild(more);
  }
}
