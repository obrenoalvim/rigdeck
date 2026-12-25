import { describePreset } from './catalog.js';
import { buildKeyFace } from './canvas.js';
import { renderSteps } from './step-fields.js';
import { icon } from '../icon.js';
import { isTab, tabLabel } from '../tabs-core.js';
import { t } from '../i18n.js';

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

const WEEK_DAYS = [
  { label: 'Domingo' },
  { label: 'Segunda-feira' },
  { label: 'Terça-feira' },
  { label: 'Quarta-feira' },
  { label: 'Quinta-feira' },
  { label: 'Sexta-feira' },
  { label: 'Sábado' }
];
const NO_SCHEDULE_KINDS = ['folder', 'fs-folder', 'widget'];

function altSection(preset, ctx) {
  const box = document.createElement('div');
  const onRow = document.createElement('div');
  onRow.className = 'pe-row';
  const onLabel = document.createElement('label');
  const onCheck = document.createElement('input');
  onCheck.type = 'checkbox';
  onCheck.checked = preset.altSteps != null;
  onCheck.addEventListener('change', () => ctx.save(onCheck.checked ? { altSteps: [] } : { altSteps: null, altName: null }));
  onLabel.append(onCheck, t('Alternar com outra ação'));
  onRow.appendChild(onLabel);
  box.appendChild(onRow);

  if (preset.altSteps != null) {
    const nameRow = document.createElement('div');
    nameRow.className = 'pe-row';
    const nameIn = document.createElement('input');
    nameIn.type = 'text';
    nameIn.maxLength = 30;
    nameIn.placeholder = t('Nome na segunda ação (opcional)');
    nameIn.setAttribute('aria-label', t('Nome na segunda ação'));
    nameIn.value = preset.altName || '';
    nameIn.addEventListener('change', () => ctx.save({ altName: nameIn.value.trim() || null }));
    nameRow.appendChild(nameIn);
    box.appendChild(nameRow);

    const altBox = document.createElement('div');
    renderSteps(altBox, preset.altSteps, (next) => ctx.isCurrent(preset) && ctx.save({ altSteps: next }), ctx);
    box.appendChild(altBox);

    const hint = document.createElement('p');
    hint.className = 'pe-hint';
    hint.textContent = t('O primeiro toque roda os passos de cima; o próximo roda estes, e assim por diante.');
    box.appendChild(hint);
  }
  return box;
}

function scheduleSection(preset, ctx) {
  const section = document.createElement('div');
  section.className = 'pe-section';
  const title = document.createElement('h3');
  title.className = 'pe-section-title';
  title.textContent = t('Horário automático');
  section.appendChild(title);

  if ([...(preset.steps || []), ...(preset.altSteps || [])].some((s) => s.type === 'power')) {
    const warn = document.createElement('p');
    warn.className = 'pe-hint';
    warn.textContent = t('Botões com Energia não podem ter horário automático.');
    section.appendChild(warn);
    return section;
  }

  const schedule = preset.schedule || null;
  const onRow = document.createElement('div');
  onRow.className = 'pe-row';
  const onLabel = document.createElement('label');
  const onCheck = document.createElement('input');
  onCheck.type = 'checkbox';
  onCheck.checked = !!schedule;
  onCheck.addEventListener('change', () => {
    ctx.save({ schedule: onCheck.checked ? { time: '09:00', days: [1, 2, 3, 4, 5] } : null });
  });
  onLabel.append(onCheck, t('Ligar horário automático'));
  onRow.appendChild(onLabel);
  section.appendChild(onRow);

  if (schedule) {
    const timeRow = document.createElement('div');
    timeRow.className = 'pe-row';
    const timeIn = document.createElement('input');
    timeIn.type = 'time';
    timeIn.value = schedule.time;
    timeIn.setAttribute('aria-label', t('Horário'));
    const commitTime = () => {
      if (!preset.schedule) return;
      if (!timeIn.value) timeIn.value = preset.schedule.time;
      if (timeIn.value === preset.schedule.time) return;
      ctx.save({ schedule: { time: timeIn.value, days: preset.schedule.days } }, false);
    };
    timeIn.addEventListener('blur', commitTime);
    timeIn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') commitTime();
    });
    timeRow.appendChild(timeIn);
    section.appendChild(timeRow);

    const daysRow = document.createElement('div');
    daysRow.className = 'pe-row pe-days';
    WEEK_DAYS.forEach(({ label: dayName }, d) => {
      const on = schedule.days.includes(d);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-ghost small pe-day';
      btn.textContent = t(dayName).charAt(0);
      btn.setAttribute('aria-label', t(dayName));
      btn.setAttribute('aria-pressed', String(on));
      if (on) btn.classList.add('active');
      btn.disabled = on && schedule.days.length === 1;
      btn.addEventListener('click', () => {
        const days = on ? schedule.days.filter((x) => x !== d) : [...schedule.days, d].sort((a, b) => a - b);
        ctx.save({ schedule: { time: preset.schedule.time, days } });
      });
      daysRow.appendChild(btn);
    });
    section.appendChild(daysRow);
  }

  const hint = document.createElement('p');
  hint.className = 'pe-hint';
  hint.textContent = t('Roda sozinho neste horário se o PC estiver ligado.');
  section.appendChild(hint);
  return section;
}

function renderBulk(root, bulk) {
  const title = document.createElement('h3');
  title.className = 'pe-section-title';
  title.textContent = t('{total} botões escolhidos', { total: bulk.count });
  root.appendChild(title);

  const moveRow = document.createElement('div');
  moveRow.className = 'pe-row';
  const moveLabel = document.createElement('span');
  moveLabel.textContent = t('Mover para');
  const select = document.createElement('select');
  select.setAttribute('aria-label', t('Mover para'));
  select.append(new Option(t('Escolha o destino'), '', true, true));
  for (const target of bulk.targets) select.append(new Option(target.label, target.id ?? 'root'));
  select.addEventListener('change', () => bulk.moveTo(select.value === 'root' ? null : select.value));
  moveRow.append(moveLabel, select);
  root.appendChild(moveRow);

  const paintRow = document.createElement('div');
  paintRow.className = 'pe-row';
  const paintLabel = document.createElement('span');
  paintLabel.textContent = t('Cor de fundo');
  const colorIn = document.createElement('input');
  colorIn.type = 'color';
  colorIn.value = '#4ea1ff';
  colorIn.setAttribute('aria-label', t('Cor de fundo dos botões escolhidos'));
  colorIn.addEventListener('change', () => bulk.paint(colorIn.value));
  const noColor = document.createElement('button');
  noColor.type = 'button';
  noColor.className = 'btn-ghost small';
  noColor.textContent = t('Tirar cor');
  noColor.addEventListener('click', () => bulk.paint(null));
  paintRow.append(paintLabel, colorIn, noColor);
  root.appendChild(paintRow);

  const actionRow = document.createElement('div');
  actionRow.className = 'pe-row';
  const dup = document.createElement('button');
  dup.type = 'button';
  dup.className = 'btn-ghost small';
  dup.textContent = t('Duplicar');
  dup.addEventListener('click', () => bulk.duplicate());
  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'btn-ghost small pe-danger';
  del.textContent = t('Apagar');
  del.addEventListener('click', () => bulk.remove());
  actionRow.append(dup, del);
  root.appendChild(actionRow);
}

export function renderInspector(root, preset, ctx) {
  root.replaceChildren();
  if (ctx.bulk) return renderBulk(root, ctx.bulk);
  if (!preset) {
    const empty = document.createElement('p');
    empty.className = 'pe-inspector-empty';
    empty.textContent = t('Escolha uma tecla para editar, ou adicione uma ação.');
    root.appendChild(empty);
    return;
  }
  if (lastId !== preset.id) {
    lastId = preset.id;
    lastVariant = 'single';
  }

  const tab = isTab(preset);

  const head = document.createElement('div');
  head.className = 'pe-insp-head';

  const preview = buildKeyFace(preset);
  preview.classList.add('pe-insp-preview');
  head.appendChild(preview);

  const headtext = document.createElement('div');
  headtext.className = 'pe-insp-headtext';

  const nameIn = document.createElement('input');
  nameIn.setAttribute('aria-label', t('Título'));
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
    btn.className = 'icon-btn pe-move';
    btn.append(icon(name));
    btn.setAttribute('aria-label', label);
    btn.disabled = !enabled;
    btn.addEventListener('click', () => ctx.shift(delta));
    return btn;
  };
  head.appendChild(moveBtn('arrow-left', t('Mover para a esquerda'), -1, ctx.canShiftLeft));
  head.appendChild(moveBtn('arrow-right', t('Mover para a direita'), 1, ctx.canShiftRight));

  const exp = document.createElement('button');
  exp.type = 'button';
  exp.className = 'icon-btn';
  exp.append(icon('download'));
  exp.setAttribute('aria-label', t('Exportar'));
  exp.title = t('Exportar para um arquivo');
  exp.addEventListener('click', () => ctx.exportPreset());
  head.appendChild(exp);

  if (!tab) {
    const dup = document.createElement('button');
    dup.type = 'button';
    dup.className = 'icon-btn';
    dup.append(icon('copy'));
    dup.setAttribute('aria-label', t('Duplicar tecla'));
    dup.title = t('Duplicar tecla');
    dup.addEventListener('click', () => ctx.duplicate());
    head.appendChild(dup);
  }

  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'icon-btn pe-danger';
  del.append(icon('trash-2'));
  del.setAttribute('aria-label', tab ? t('Apagar aba e o que tem dentro') : t('Apagar tecla'));
  del.addEventListener('click', () => ctx.remove());
  head.appendChild(del);

  root.appendChild(head);

  const secA = document.createElement('div');
  secA.className = 'pe-section';
  const titleA = document.createElement('h3');
  titleA.className = 'pe-section-title';
  titleA.textContent = t('Aparência');
  secA.appendChild(titleA);

  const row1 = document.createElement('div');
  row1.className = 'pe-row';

  const iconIn = document.createElement('input');
  iconIn.placeholder = t('Emoji');
  iconIn.maxLength = '8';
  iconIn.setAttribute('aria-label', t('Ícone emoji'));
  iconIn.value = preset.icon || '';
  iconIn.addEventListener('change', () => ctx.save({ icon: iconIn.value.trim() }));
  row1.appendChild(iconIn);

  const imgLabel = document.createElement('label');
  imgLabel.className = 'btn-ghost small';
  imgLabel.append(icon('image'), ' ' + t('Imagem'));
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
  if (!tab) row1.appendChild(imgLabel);

  if (preset.iconImage) {
    const clearImg = document.createElement('button');
    clearImg.type = 'button';
    clearImg.className = 'btn-ghost small';
    clearImg.textContent = t('Tirar imagem');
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
  bgLabel.append(t('Cor de fundo'));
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

  if (!tab) secA.appendChild(row2);

  const row3 = document.createElement('div');
  row3.className = 'pe-row';

  const titleLabel = document.createElement('span');
  titleLabel.textContent = t('Título');
  row3.appendChild(titleLabel);

  const seg = document.createElement('div');
  seg.className = 'pe-seg';
  const curPos = preset.titlePos || 'bottom';
  segButton(seg, t('Embaixo'), 'bottom', curPos, (value) => ctx.save({ titlePos: value }));
  segButton(seg, t('Em cima'), 'top', curPos, (value) => ctx.save({ titlePos: value }));
  segButton(seg, t('Oculto'), 'hidden', curPos, (value) => ctx.save({ titlePos: value }));
  row3.appendChild(seg);

  if (!tab) secA.appendChild(row3);
  if (preset.kind !== 'widget') root.appendChild(secA);

  const secB = document.createElement('div');
  secB.className = 'pe-section';
  const titleB = document.createElement('h3');
  titleB.className = 'pe-section-title';
  titleB.textContent = t('Ação');
  secB.appendChild(titleB);

  if (tab) {
    const hint = document.createElement('p');
    hint.className = 'pe-hint';
    hint.textContent = t('Tela separada. As teclas que você adicionar agora ficam só nesta aba.');
    secB.appendChild(hint);
  } else if (preset.kind === 'folder') {
    const hint = document.createElement('p');
    hint.className = 'pe-hint';
    hint.textContent = t('Pasta. Toque duas vezes na tecla para entrar.');
    secB.appendChild(hint);
    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'btn-solid';
    openBtn.textContent = t('Abrir pasta');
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
    chgBtn.textContent = t('Trocar pasta');
    chgBtn.addEventListener('click', async () => {
      const p = await ctx.chooseFolder();
      if (p) ctx.save({ path: p });
    });
    fsRow.appendChild(chgBtn);
    secB.appendChild(fsRow);
  } else if (preset.kind === 'widget') {
    const hint = document.createElement('p');
    hint.className = 'pe-hint';
    hint.textContent = t('{descricao}. Configure no próprio deck.', { descricao: describePreset(preset) });
    secB.appendChild(hint);
    const sizeRow = document.createElement('div');
    sizeRow.className = 'pe-row';
    const sizeLabel = document.createElement('span');
    sizeLabel.textContent = t('Tamanho');
    sizeRow.appendChild(sizeLabel);
    const sizeSeg = document.createElement('div');
    sizeSeg.className = 'pe-seg';
    const curSize = preset.size || '1x1';
    segButton(sizeSeg, t('Pequeno'), '1x1', curSize, (value) => ctx.save({ size: value }));
    segButton(sizeSeg, t('Largo'), '2x1', curSize, (value) => ctx.save({ size: value }));
    segButton(sizeSeg, t('Grande'), '2x2', curSize, (value) => ctx.save({ size: value }));
    sizeRow.appendChild(sizeSeg);
    secB.appendChild(sizeRow);
  } else {
    const variantSeg = document.createElement('div');
    variantSeg.className = 'pe-seg';
    segButton(variantSeg, t('Toque'), 'single', lastVariant, (value) => {
      lastVariant = value;
      renderInspector(root, preset, ctx);
    });
    segButton(variantSeg, t('Toque duplo'), 'double', lastVariant, (value) => {
      lastVariant = value;
      renderInspector(root, preset, ctx);
    });
    secB.appendChild(variantSeg);

    const stepsBox = document.createElement('div');
    const steps = lastVariant === 'double' ? (preset.doubleSteps || []) : (preset.steps || []);
    renderSteps(stepsBox, steps, (next) => {
      if (!ctx.isCurrent(preset)) return;
      ctx.save(lastVariant === 'double' ? { doubleSteps: next } : { steps: next });
      const url = next[0]?.type === 'launch' ? next[0].target : '';
      if (preset.name === 'Site' && /^https?:\/\/[^/]+\.[^/]+/i.test(url ?? '')) {
        ctx.linkTitle(url).then((title) => {
          if (title && preset.name === 'Site') ctx.save({ name: [...title].slice(0, 30).join('') });
        });
      }
    }, ctx);
    secB.appendChild(stepsBox);
    if (lastVariant === 'single') secB.appendChild(altSection(preset, ctx));

    const holdHint = document.createElement('p');
    holdHint.className = 'pe-hint';
    holdHint.textContent = t('Segurar a tecla no deck fecha o que ela abriu.');
    secB.appendChild(holdHint);

    const confirmRow = document.createElement('div');
    confirmRow.className = 'pe-row';
    const confirmLabel = document.createElement('label');
    const confirmCheck = document.createElement('input');
    confirmCheck.type = 'checkbox';
    confirmCheck.checked = !!preset.confirm;
    confirmCheck.addEventListener('change', () => ctx.save({ confirm: confirmCheck.checked || null }));
    confirmLabel.append(confirmCheck, t('Perguntar antes de executar'));
    confirmRow.appendChild(confirmLabel);
    secB.appendChild(confirmRow);
  }

  root.appendChild(secB);

  if (!tab && !NO_SCHEDULE_KINDS.includes(preset.kind)) root.appendChild(scheduleSection(preset, ctx));

  if (!tab && ctx.tabs.length && (!preset.parentId || ctx.tabs.some((item) => item.id === preset.parentId))) {
    const row = document.createElement('div');
    row.className = 'pe-row';
    const label = document.createElement('span');
    label.textContent = t('Aba');
    const select = document.createElement('select');
    select.setAttribute('aria-label', t('Aba onde a tecla aparece'));
    for (const item of [{ id: '', name: t('Início') }, ...ctx.tabs]) select.append(new Option(tabLabel(item), item.id));
    select.value = preset.parentId || '';
    select.addEventListener('change', () => ctx.save({ parentId: select.value || null }));
    row.append(label, select);
    secB.appendChild(row);
  }

  if (preset.kind === 'launcher' || preset.kind === 'folder') {
    const more = document.createElement('details');
    more.className = 'pe-more';
    more.open = moreOpen;
    more.addEventListener('toggle', () => (moreOpen = more.open));
    const summary = document.createElement('summary');
    summary.textContent = t('Mais opções');
    more.appendChild(summary);

    if (preset.kind === 'launcher') {
      const stateRow = document.createElement('div');
      stateRow.className = 'pe-row';

      const stateSel = document.createElement('select');
      stateSel.setAttribute('aria-label', t('Estado da tecla'));
      const states = [
        { value: '', label: 'Sem estado' },
        { value: 'obs-mic', label: 'OBS: mic mudo' },
        { value: 'obs-record', label: 'OBS: gravando' },
        { value: 'obs-stream', label: 'OBS: ao vivo' },
        { value: 'mic-muted', label: 'Microfone mudo (Windows)' },
        { value: 'master-muted', label: 'Som mudo (Windows)' }
      ];
      for (const { value, label: text } of states) {
        const o = document.createElement('option');
        o.value = value;
        o.textContent = t(text);
        if (value === preset.stateSource) o.selected = true;
        stateSel.appendChild(o);
      }
      stateRow.appendChild(stateSel);

      const iconOnIn = document.createElement('input');
      iconOnIn.maxLength = '8';
      iconOnIn.placeholder = t('Ícone ligado');
      iconOnIn.setAttribute('aria-label', t('Ícone quando ligado'));
      iconOnIn.value = preset.iconOn || '';
      iconOnIn.disabled = !preset.stateSource;
      iconOnIn.addEventListener('change', () => {
        const state = stateSel.value || null;
        ctx.save({ stateSource: state, iconOn: state ? iconOnIn.value.trim() : null, colorOn: state ? colorOnIn.value : null });
      });
      stateRow.appendChild(iconOnIn);

      const colorOnIn = document.createElement('input');
      colorOnIn.type = 'color';
      colorOnIn.setAttribute('aria-label', t('Cor quando ligado'));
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
    liveSel.setAttribute('aria-label', t('Valor ao vivo'));
    const lives = [
      { value: '', label: 'Nenhum' },
      { value: 'cpu', label: 'CPU %' },
      { value: 'ram', label: 'RAM %' },
      { value: 'disk', label: 'Disco livre' },
      { value: 'clock', label: 'Relógio' }
    ];
    for (const { value, label: text } of lives) {
      const o = document.createElement('option');
      o.value = value;
      o.textContent = t(text);
      if (value === preset.liveSource) o.selected = true;
      liveSel.appendChild(o);
    }
    liveSel.addEventListener('change', () => ctx.save({ liveSource: liveSel.value || null }));
    liveRow.appendChild(liveSel);
    if (!tab) more.appendChild(liveRow);

    if (preset.kind === 'folder') {
      const trigRow = document.createElement('div');
      trigRow.className = 'pe-row';
      const trigIn = document.createElement('input');
      trigIn.placeholder = t('Abrir sozinha com: processos separados por vírgula, ex.: cs2');
      trigIn.setAttribute('aria-label', t('Abrir sozinha quando eu abrir'));
      trigIn.value = preset.triggerProcess || '';
      trigIn.addEventListener('change', () => ctx.save({ triggerProcess: trigIn.value.trim() || null }));
      trigRow.appendChild(trigIn);
      more.appendChild(trigRow);
    }

    root.appendChild(more);
  }
}
