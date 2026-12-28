import { $ } from './dom.js';
import { uid, money } from './format.js';
import { activeMembers } from './state.js';
import { sharesFromReceiptItems } from './receipt-parse.js';

/** @typedef {{ id: string, label: string, amount: number, memberIds: string[] }} SplitLine */

/** @type {SplitLine[]} */
let lines = [];

function defaultParticipantIds() {
  const root = $('participantChoices');
  if (!root) return activeMembers().map((m) => m.id);
  const checked = [...root.querySelectorAll('input:checked')].map((x) => x.value);
  return checked.length ? checked : activeMembers().map((m) => m.id);
}

function filterAllowedMemberIds(ids) {
  const allowed = new Set(defaultParticipantIds());
  return (Array.isArray(ids) ? ids : []).filter((id) => allowed.has(id));
}

/** Default assignees for a new line (everyone on the bill). */
function defaultLineMemberIds() {
  return [...defaultParticipantIds()];
}

function blankLine() {
  return { id: uid(), label: '', amount: 0, memberIds: defaultLineMemberIds() };
}

function toReceiptShape(list) {
  return list
    .filter((l) => l.label.trim() && Number(l.amount) > 0)
    .map((l) => ({
      id: l.id,
      label: l.label.trim(),
      amount: Number(l.amount),
      kind: 'item',
      included: true,
      memberIds: filterAllowedMemberIds(l.memberIds),
      feeSplit: 'equal',
    }));
}

export function hasFilledSplitLines() {
  return lines.some((l) => l.label.trim() && Number(l.amount) > 0);
}

export function setSplitLines(next) {
  lines = (next?.length ? next : [blankLine()]).map((l) => ({
    id: l.id || uid(),
    label: l.label || '',
    amount: Number(l.amount) || 0,
    memberIds: filterAllowedMemberIds(l.memberIds),
  }));
  renderSplitLinesPanel();
}

export function getSplitLines() {
  return lines.map((l) => ({
    id: l.id,
    label: l.label.trim(),
    amount: Number(l.amount) || 0,
    memberIds: filterAllowedMemberIds(l.memberIds),
  }));
}

export function computeSplitFromLines(participantIds) {
  const shaped = toReceiptShape(lines);
  if (!shaped.length) throw new Error('Add at least one line with description and amount.');
  for (const l of lines) {
    if (!l.label.trim() || !(Number(l.amount) > 0)) continue;
    if (!filterAllowedMemberIds(l.memberIds).length) {
      throw new Error(`Pick who shares “${l.label.trim()}” in Shared.`);
    }
  }
  return sharesFromReceiptItems(shaped, participantIds);
}

function removeLine(id) {
  lines = lines.filter((l) => l.id !== id);
  if (!lines.length) lines = [blankLine()];
  renderSplitLinesPanel();
}

function memberLabel(id) {
  return activeMembers().find((m) => m.id === id)?.name || 'Traveler';
}

function pickerSummaryText(ids) {
  const allowed = defaultParticipantIds();
  const picked = filterAllowedMemberIds(ids);
  if (!picked.length) return 'Choose people';
  if (picked.length === allowed.length && allowed.length > 1) return 'Everyone';
  if (picked.length === 1) return memberLabel(picked[0]);
  if (picked.length === 2) return `${memberLabel(picked[0])}, ${memberLabel(picked[1])}`;
  if (picked.length > 2) return `${memberLabel(picked[0])} +${picked.length - 1}`;
  return 'Choose people';
}

function closeAllSplitPickers() {
  document.querySelectorAll('.split-multi-select.is-open').forEach((el) => {
    el.classList.remove('is-open');
    const menu = el.querySelector('.split-multi-select-menu');
    const btn = el.querySelector('.split-multi-select-btn');
    const backdrop = el.querySelector('.split-multi-backdrop');
    if (menu) menu.hidden = true;
    if (btn) btn.setAttribute('aria-expanded', 'false');
    if (backdrop) backdrop.hidden = true;
    el.closest('.split-line-row')?.classList.remove('picker-open');
  });
  document.removeEventListener('click', splitPickerDocClose);
  document.body.classList.remove('split-picker-sheet-open');
}

function splitPickerDocClose(ev) {
  if (ev.target.closest('.split-multi-select')) return;
  closeAllSplitPickers();
}

function renderMultiSelect(line, host) {
  host.replaceChildren();
  const row = () => host.closest('.split-line-row');
  const useSheet = () => window.matchMedia('(max-width: 560px)').matches;

  const wrap = document.createElement('div');
  wrap.className = 'split-multi-select';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'split-multi-select-btn';
  btn.setAttribute('aria-haspopup', 'listbox');
  btn.setAttribute('aria-expanded', 'false');

  const valueEl = document.createElement('span');
  valueEl.className = 'split-multi-select-value';
  valueEl.textContent = pickerSummaryText(line.memberIds);

  const chevron = document.createElement('span');
  chevron.className = 'split-multi-select-chevron';
  chevron.setAttribute('aria-hidden', 'true');
  btn.append(valueEl, chevron);

  const backdrop = document.createElement('div');
  backdrop.className = 'split-multi-backdrop';
  backdrop.hidden = true;
  backdrop.onclick = () => closeAllSplitPickers();

  const menu = document.createElement('div');
  menu.className = 'split-multi-select-menu';
  menu.hidden = true;
  menu.setAttribute('role', 'listbox');
  menu.setAttribute('aria-multiselectable', 'true');
  menu.onclick = (e) => e.stopPropagation();

  const head = document.createElement('div');
  head.className = 'split-multi-select-head';
  head.innerHTML = '<strong>Who shares this?</strong><span class="split-multi-count"></span>';

  const options = document.createElement('div');
  options.className = 'split-multi-select-options';

  const foot = document.createElement('div');
  foot.className = 'split-multi-select-foot';

  const quickRow = document.createElement('div');
  quickRow.className = 'split-multi-quick-row';

  const allBtn = document.createElement('button');
  allBtn.type = 'button';
  allBtn.className = 'text-btn';
  allBtn.textContent = 'Select all';

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'text-btn danger';
  clearBtn.textContent = 'Clear all';

  const doneBtn = document.createElement('button');
  doneBtn.type = 'button';
  doneBtn.className = 'btn btn-primary btn-compact split-multi-done';
  doneBtn.textContent = 'Done';

  quickRow.append(allBtn, clearBtn);
  foot.append(quickRow, doneBtn);
  menu.append(head, options, foot);

  const allowed = defaultParticipantIds();
  const members = activeMembers().filter((m) => allowed.includes(m.id));
  const list = members.length ? members : activeMembers();
  const selected = new Set(filterAllowedMemberIds(line.memberIds));

  const countEl = head.querySelector('.split-multi-count');

  const sync = () => {
    const next = [...options.querySelectorAll('input:checked')].map((x) => x.value);
    line.memberIds = filterAllowedMemberIds(next);
    valueEl.textContent = pickerSummaryText(line.memberIds);
    if (countEl) {
      const n = line.memberIds.length;
      if (n === 0) countEl.textContent = 'None';
      else countEl.textContent = n === list.length ? 'All' : `${n} selected`;
    }
    options.querySelectorAll('.split-multi-option').forEach((lab) => {
      const cb = lab.querySelector('input');
      lab.classList.toggle('is-selected', Boolean(cb?.checked));
    });
    refreshSplitLineSummary();
  };

  list.forEach((m) => {
    const lab = document.createElement('label');
    lab.className = `split-multi-option${selected.has(m.id) ? ' is-selected' : ''}`;
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = m.id;
    cb.checked = selected.has(m.id);
    cb.onchange = sync;
    const span = document.createElement('span');
    span.className = 'split-multi-option-label';
    span.textContent = m.name;
    const mark = document.createElement('span');
    mark.className = 'split-multi-option-mark';
    mark.setAttribute('aria-hidden', 'true');
    lab.append(cb, span, mark);
    options.append(lab);
  });

  allBtn.onclick = (e) => {
    e.preventDefault();
    options.querySelectorAll('input').forEach((cb) => {
      cb.checked = true;
    });
    sync();
  };

  clearBtn.onclick = (e) => {
    e.preventDefault();
    options.querySelectorAll('input').forEach((cb) => {
      cb.checked = false;
    });
    sync();
  };

  doneBtn.onclick = (e) => {
    e.preventDefault();
    closeAllSplitPickers();
  };

  sync();

  const openMenu = () => {
    closeAllSplitPickers();
    wrap.classList.add('is-open');
    menu.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    row()?.classList.add('picker-open');
    if (useSheet()) {
      menu.classList.add('is-sheet');
      backdrop.hidden = false;
      document.body.classList.add('split-picker-sheet-open');
    } else {
      menu.classList.remove('is-sheet');
      backdrop.hidden = true;
    }
    setTimeout(() => document.addEventListener('click', splitPickerDocClose), 0);
  };

  btn.onclick = (e) => {
    e.stopPropagation();
    if (wrap.classList.contains('is-open')) closeAllSplitPickers();
    else openMenu();
  };

  wrap.append(btn, backdrop, menu);
  host.append(wrap);
}

function syncAmountFromLines() {
  const sum = lines.reduce((s, l) => s + (Number(l.amount) > 0 ? Number(l.amount) : 0), 0);
  const rounded = Math.round(sum * 100) / 100;
  if (rounded > 0) $('expenseAmount').value = rounded.toFixed(2);
}

function refreshSplitLineSummary() {
  const filled = hasFilledSplitLines();
  if (filled) syncAmountFromLines();
  const box = $('splitLineSummary');
  if (!box) return;
  box.hidden = !filled;
  const summaryEqual = $('splitCheck');
  if (summaryEqual) summaryEqual.hidden = filled;
  if (!filled) {
    document.dispatchEvent(new CustomEvent('roamledger-split-lines-changed'));
    return;
  }
  const ids = defaultParticipantIds();
  try {
    const { shares, total } = computeSplitFromLines(ids);
    const cur = $('expenseCurrency')?.value || '';
    const parts = Object.entries(shares)
      .filter(([, v]) => v > 0.009)
      .map(([id, v]) => {
        const name = activeMembers().find((m) => m.id === id)?.name || 'Traveler';
        return `${name} ${money(v, cur)}`;
      });
    box.textContent = parts.length
      ? `Lines total ${money(total, cur)} → ${parts.join(' · ')}`
      : 'Add each line and choose who shares it.';
    box.className = 'split-summary split-summary-lines';
  } catch {
    box.textContent = 'Add each line and choose who shares it.';
    box.className = 'split-summary split-summary-lines';
  }
  document.dispatchEvent(new CustomEvent('roamledger-split-lines-changed'));
}

export function renderSplitLinesPanel() {
  const root = $('manualSplitPanel');
  if (!root) return;
  root.replaceChildren();

  const table = document.createElement('div');
  table.className = 'split-lines-table';
  table.innerHTML = `<div class="split-lines-cols" aria-hidden="true"><span>Item</span><span>Shared</span><span>Amount</span><span></span></div>`;
  const list = document.createElement('div');
  list.className = 'split-lines-list';
  table.append(list);
  root.append(table);

  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'btn-add-line';
  addBtn.id = 'addSplitLineBtn';
  addBtn.textContent = '＋ Add line';
  root.append(addBtn);

  lines.forEach((line) => {
    line.memberIds = filterAllowedMemberIds(line.memberIds);

    const row = document.createElement('div');
    row.className = 'split-line-row';
    row.dataset.id = line.id;

    const main = document.createElement('div');
    main.className = 'split-line-main';

    const desc = document.createElement('input');
    desc.type = 'text';
    desc.className = 'split-line-desc';
    desc.placeholder = 'What was it?';
    desc.maxLength = 120;
    desc.value = line.label;
    desc.oninput = () => {
      line.label = desc.value;
      refreshSplitLineSummary();
    };

    const amt = document.createElement('input');
    amt.type = 'number';
    amt.className = 'split-line-amt';
    amt.placeholder = '0';
    amt.min = '0';
    amt.step = '0.01';
    amt.inputMode = 'decimal';
    amt.value = line.amount > 0 ? String(line.amount) : '';
    amt.oninput = () => {
      line.amount = Number(amt.value) || 0;
      refreshSplitLineSummary();
    };

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'text-btn danger split-line-remove';
    remove.setAttribute('aria-label', 'Remove line');
    remove.textContent = '×';
    remove.onclick = () => removeLine(line.id);

    const pickerHost = document.createElement('div');
    pickerHost.className = 'split-line-picker';
    renderMultiSelect(line, pickerHost);

    main.append(desc, pickerHost, amt, remove);
    row.append(main);
    list.append(row);
  });

  addBtn.onclick = () => {
    lines.push(blankLine());
    renderSplitLinesPanel();
    root.querySelector('.split-line-desc:last-of-type')?.focus();
  };

  refreshSplitLineSummary();
}

export function onSplitParticipantsChanged() {
  if (!$('manualSplitPanel')) return;
  lines.forEach((line) => {
    line.memberIds = filterAllowedMemberIds(line.memberIds);
  });
  renderSplitLinesPanel();
}