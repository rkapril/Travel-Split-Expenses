import { persist } from './db.js';
import { appState, currentTrip, activeMembers } from './state.js';
import { $, showModal, closeModal, showToast } from './dom.js';
import { today, uid } from './format.js';
import { fillCurrency } from './currency.js';
import { tripDefaultRate } from './rates.js';
import { refreshApp } from './refresh.js';

function parsePasteLines(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    let name;
    let amount;
    const tail = t.match(/^(.+?)\s+([0-9]+(?:\.[0-9]{1,2})?)\s*$/);
    const head = t.match(/^([0-9]+(?:\.[0-9]{1,2})?)\s+(.+?)\s*$/);
    if (tail) {
      name = tail[1].trim();
      amount = Number(tail[2]);
    } else if (head) {
      amount = Number(head[1]);
      name = head[2].trim();
    } else continue;
    if (name && Number.isFinite(amount) && amount > 0) rows.push({ name, amount });
  }
  return rows;
}

function batchRowHtml(name = '', amount = '') {
  return `<div class="batch-row">
    <input type="text" class="batch-name" placeholder="Description" value="${name.replace(/"/g, '&quot;')}" maxlength="120">
    <input type="number" class="batch-amount" placeholder="0.00" min="0.01" step="0.01" inputmode="decimal" value="${amount}">
    <button type="button" class="text-btn danger batch-remove" aria-label="Remove row">×</button>
  </div>`;
}

function wireBatchRemove(btn) {
  btn.onclick = () => {
    btn.closest('.batch-row')?.remove();
    const root = $('batchRows');
    if (!root.querySelector('.batch-row')) root.insertAdjacentHTML('beforeend', batchRowHtml());
    wireBatchRemove(root.querySelector('.batch-remove'));
    updateBatchLinesTotal();
  };
}

function renderBatchRows(rows = [{ name: '', amount: '' }, { name: '', amount: '' }, { name: '', amount: '' }]) {
  const root = $('batchRows');
  root.innerHTML = rows.map((r) => batchRowHtml(r.name, r.amount === '' ? '' : String(r.amount))).join('');
  root.querySelectorAll('.batch-remove').forEach(wireBatchRemove);
  updateBatchLinesTotal();
}

function sumBatchLineAmounts() {
  return [...$('batchRows').querySelectorAll('.batch-amount')]
    .map((el) => Number(el.value))
    .filter((n) => Number.isFinite(n) && n > 0)
    .reduce((s, n) => s + n, 0);
}

function formatMoney(n, currency) {
  if (!Number.isFinite(n)) return '—';
  const rounded = Math.round(n * 100) / 100;
  return currency ? `${rounded.toFixed(2)} ${currency}` : rounded.toFixed(2);
}

function updateBatchLinesTotal() {
  const trip = currentTrip();
  const cur = $('batchCurrency')?.value || trip?.currency || '';
  const sum = sumBatchLineAmounts();
  const el = $('batchLinesTotal');
  if (!el) return;
  el.textContent = sum > 0 ? `Lines total: ${formatMoney(sum, cur)}` : 'Lines total: —';
  const receipt = Number($('batchReceiptTotal')?.value);
  const hint = $('batchTotalHint');
  if (!hint) return;
  if (!Number.isFinite(receipt) || receipt <= 0 || sum <= 0) {
    hint.hidden = true;
    hint.className = 'batch-total-hint field-help';
    return;
  }
  const diff = Math.round((sum - receipt) * 100) / 100;
  hint.hidden = false;
  if (Math.abs(diff) < 0.01) {
    hint.textContent = 'Matches receipt total.';
    hint.className = 'batch-total-hint field-help ok';
  } else {
    hint.textContent =
      diff > 0
        ? `Lines are ${formatMoney(diff, cur)} over the receipt total.`
        : `Lines are ${formatMoney(-diff, cur)} under the receipt total.`;
    hint.className = 'batch-total-hint field-help warn';
  }
}

function readBatchRows() {
  return [...$('batchRows').querySelectorAll('.batch-row')]
    .map((row) => ({
      name: row.querySelector('.batch-name').value.trim(),
      amount: Number(row.querySelector('.batch-amount').value),
    }))
    .filter((r) => r.name && Number.isFinite(r.amount) && r.amount > 0);
}

function equalParticipants() {
  return activeMembers().map((m) => m.id);
}

export function openBatchExpense() {
  const trip = currentTrip();
  if (!trip) {
    showToast('Create a trip first.');
    return;
  }
  $('batchDate').value = today();
  $('batchCategory').value = 'Food';
  fillCurrency($('batchCurrency'), trip.currency);
  $('batchRate').value = '1';
  const payer = $('batchPayer');
  payer.innerHTML = activeMembers()
    .map((m) => `<option value="${m.id}">${m.name}</option>`)
    .join('');
  payer.value = trip.selfMemberId || activeMembers()[0]?.id || '';
  $('batchPaste').value = '';
  $('batchReceiptTotal').value = '';
  renderBatchRows();
  updateBatchRateUi();
  showModal('batchExpenseModal');
  $('batchRows').querySelector('.batch-name')?.focus();
}

function updateBatchRateUi() {
  const trip = currentTrip();
  const cur = $('batchCurrency').value;
  const foreign = cur !== trip.currency;
  $('batchRate').disabled = !foreign;
  if (!foreign) $('batchRate').value = '1';
  else {
    const preset = tripDefaultRate(trip, cur);
    if (preset != null && Number($('batchRate').value) === 1) $('batchRate').value = preset;
  }
  $('batchRateHelp').textContent = foreign
    ? `1 ${cur} in ${trip.currency} (settle-up).`
    : `Amounts are in ${trip.currency}.`;
  updateBatchLinesTotal();
}

async function saveBatchExpenses() {
  const trip = currentTrip();
  const rows = readBatchRows();
  if (!rows.length) {
    showToast('Add at least one line with description and amount.');
    return;
  }
  const currency = $('batchCurrency').value;
  const rate = currency === trip.currency ? 1 : Number($('batchRate').value);
  if (!Number.isFinite(rate) || rate <= 0) {
    showToast('Enter a valid conversion rate.');
    return;
  }
  const paidBy = $('batchPayer').value;
  const category = $('batchCategory').value;
  const date = $('batchDate').value || today();
  const ids = equalParticipants();
  if (!ids.length) {
    showToast('Add travelers on the trip first.');
    return;
  }
  const now = new Date().toISOString();
  for (const row of rows) {
    const record = {
      id: uid(),
      tripId: trip.id,
      name: row.name,
      amount: row.amount,
      currency,
      rate,
      baseAmount: Math.round(row.amount * rate * 100) / 100,
      category,
      paidBy,
      date,
      note: '',
      splitMethod: 'equal',
      participants: ids,
      shares: {},
      updatedAt: now,
      createdAt: now,
    };
    appState.expenses.push(record);
  }
  try {
    await persist(appState);
    closeModal('batchExpenseModal');
    refreshApp();
    showToast(`Saved ${rows.length} expenses.`);
  } catch {
    showToast('Could not save. Storage may be full.');
  }
}

export function wireBatchExpenses() {
  $('addMultipleBtn')?.addEventListener('click', openBatchExpense);
  $('addBatchRowBtn')?.addEventListener('click', () => {
    $('batchRows').insertAdjacentHTML('beforeend', batchRowHtml());
    wireBatchRemove($('batchRows').lastElementChild.querySelector('.batch-remove'));
  });
  $('batchRows')?.addEventListener('input', updateBatchLinesTotal);
  $('batchReceiptTotal')?.addEventListener('input', updateBatchLinesTotal);
  $('batchPasteBtn')?.addEventListener('click', () => {
    const parsed = parsePasteLines($('batchPaste').value);
    if (!parsed.length) {
      showToast('Paste lines like: Dinner 42.50 or 12 Taxi');
      return;
    }
    renderBatchRows(parsed);
  });
  $('batchCurrency')?.addEventListener('change', updateBatchRateUi);
  $('batchForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    saveBatchExpenses();
  });
}