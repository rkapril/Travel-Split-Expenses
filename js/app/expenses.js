import { catIcon } from './constants.js';
import { persist } from './db.js';
import { $, showModal, closeModal, showToast } from './dom.js';
import { esc, money, dateLabel, today, uid } from './format.js';
import { fillCurrency } from './currency.js';
import { resolveExchangeRate, tripDefaultRate, manualRateHint } from './rates.js';
import { shareMapForForm, getShares } from './splits.js';
import {
  setSplitLines,
  getSplitLines,
  hasFilledSplitLines,
  computeSplitFromLines,
  onSplitParticipantsChanged,
} from './split-lines-ui.js';

let perPersonSplitOpen = false;
let splitPayerOnly = false;
import {
  appState,
  currentTrip,
  activeMembers,
  tripExpenses,
  memberName,
  editingExpenseId,
  setEditingExpenseId,
  receiptBlob,
  setReceiptBlob,
} from './state.js';
import { refreshApp } from './refresh.js';

function renderRateHelp() {
  const trip = currentTrip();
  const exp = $('expenseCurrency').value;
  const foreign = exp !== trip.currency;
  $('expenseRate').disabled = !foreign;
  const fetchBtn = $('fetchRateBtn');
  const useDefaultBtn = $('useTripRateBtn');
  if (fetchBtn) fetchBtn.hidden = !foreign;
  if (useDefaultBtn) useDefaultBtn.hidden = !foreign;
  if (!foreign) {
    $('expenseRate').value = '1';
    $('rateHelp').textContent = `Payback and balances use ${trip.currency}.`;
    return;
  }
  const rate = Number($('expenseRate').value);
  const amt = Number($('expenseAmount').value);
  let extra = '';
  if (Number.isFinite(rate) && rate > 0 && Number.isFinite(amt) && amt > 0) {
    extra = ` → about ${money(amt * rate, trip.currency)} in ${trip.currency} for settle-up.`;
  }
  const hint = manualRateHint(exp, trip.currency);
  const preset = tripDefaultRate(trip, exp);
  let setup = '';
  if (preset == null) {
    setup =
      ' Trip settings → Default rates (e.g. EUR 1.08) avoids typing every time.';
  }
  $('rateHelp').textContent = `${hint}${extra}${setup}`;
  const box = $('rateManualBox');
  if (box) {
    const rateOk = Number.isFinite(rate) && rate > 0;
    box.hidden = foreign && preset == null && !rateOk ? false : true;
  }
}

async function tryQuietRate() {
  const trip = currentTrip();
  const from = $('expenseCurrency').value;
  const to = trip.currency;
  if (from === to) return;
  const current = Number($('expenseRate').value);
  if (Number.isFinite(current) && current > 0 && current !== 1) return;
  try {
    const { rate, source } = await resolveExchangeRate(from, to, trip.fxDefaults);
    if (source === 'live' || source === 'cache' || source === 'trip-default') applyRateToForm(rate);
  } catch {
    maybePrefillTripDefaultRate();
  }
}

function applyRateToForm(rate) {
  $('expenseRate').value = String(Math.round(rate * 1000000) / 1000000);
  renderRateHelp();
  updateSplitCheck();
}

function maybePrefillTripDefaultRate() {
  const trip = currentTrip();
  const from = $('expenseCurrency').value;
  if (from === trip.currency) return;
  const current = Number($('expenseRate').value);
  if (Number.isFinite(current) && current > 0 && current !== 1) return;
  const preset = tripDefaultRate(trip, from);
  if (preset == null) return;
  applyRateToForm(preset);
}

async function applyFetchedRate() {
  const trip = currentTrip();
  const from = $('expenseCurrency').value;
  const to = trip.currency;
  if (from === to) return;
  const btn = $('fetchRateBtn');
  if (btn) btn.disabled = true;
  $('rateHelp').textContent = 'Looking up rate…';
  try {
    const { rate, source, cachedAt } = await resolveExchangeRate(from, to, trip.fxDefaults);
    applyRateToForm(rate);
    if (source === 'live') showToast(`1 ${from} ≈ ${rate.toFixed(4)} ${to} (live rate).`);
    else if (source === 'cache') {
      const when = cachedAt ? new Date(cachedAt).toLocaleDateString() : 'saved';
      showToast(`Offline — using saved rate from ${when}.`);
    } else showToast(`Using trip default: 1 ${from} = ${rate} ${to}.`);
  } catch {
    const preset = tripDefaultRate(trip, from);
    if (preset != null) {
      applyRateToForm(preset);
      showToast(`Using trip default rate. Set more under Trip settings → Default rates.`);
    } else {
      showToast(
        'No online rate. In Trip settings add a default (e.g. EUR 1.08), or type your bank rate.',
      );
    }
    renderRateHelp();
  } finally {
    if (btn) btn.disabled = false;
  }
}

function settleAmount(expense) {
  return Number(expense.baseAmount ?? Number(expense.amount) * (Number(expense.rate) || 1));
}

function memberSettleShare(expense, memberId) {
  return Number(getShares(expense)[memberId] || 0) * (Number(expense.rate) || 1);
}

function renderDayBreakdown(filteredList) {
  const wrap = $('dayBreakdown');
  const root = $('dayBreakdownList');
  const trip = currentTrip();
  if (!wrap || !root || !trip) return;
  if (!filteredList.length) {
    wrap.hidden = true;
    root.innerHTML = '';
    return;
  }
  wrap.hidden = false;
  wrap.open = true;
  /** @type {Map<string, { total: number, members: Map<string, number>, count: number }>} */
  const byDay = new Map();
  for (const e of filteredList) {
    const day = e.date || '—';
    if (!byDay.has(day)) byDay.set(day, { total: 0, members: new Map(), count: 0 });
    const bucket = byDay.get(day);
    bucket.total += settleAmount(e);
    bucket.count += 1;
    for (const [id, share] of Object.entries(getShares(e))) {
      const amt = Number(share) * (Number(e.rate) || 1);
      if (amt < 0.005) continue;
      bucket.members.set(id, (bucket.members.get(id) || 0) + amt);
    }
  }
  const rows = [...byDay.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  const tripTotal = rows.reduce((s, [, bucket]) => s + bucket.total, 0);
  const cur = trip.currency;
  const selfId = trip.selfMemberId;
  root.innerHTML = rows
    .map(([day, bucket]) => {
      const pct = tripTotal > 0 ? Math.min(100, Math.round((bucket.total / tripTotal) * 100)) : 0;
      const people = [...bucket.members.entries()].sort((a, b) => b[1] - a[1]);
      const peopleHtml = people.length
        ? `<ul class="day-breakdown-people">${people
            .map(([id, amt]) => {
              const you = id === selfId ? ' <span class="day-you">you</span>' : '';
              return `<li><span class="day-person-name">${esc(memberName(id))}${you}</span><span class="day-person-amt">${money(amt, cur)}</span></li>`;
            })
            .join('')}</ul>`
        : '';
      return `<div class="day-breakdown-row" role="listitem">
        <div class="day-breakdown-meta">
          <span class="day-breakdown-date">${esc(dateLabel(day === '—' ? '' : day)) || 'No date'}</span>
          <span class="day-breakdown-count">${bucket.count} expense${bucket.count === 1 ? '' : 's'}</span>
        </div>
        <strong class="day-breakdown-total">${money(bucket.total, cur)}</strong>
        <div class="day-breakdown-bar-wrap" aria-hidden="true"><i class="day-breakdown-bar" style="width:${pct}%"></i></div>
        ${peopleHtml}
      </div>`;
    })
    .join('');
}

export function renderExpenses() {
  const filter = $('filterCategory').value;
  const list = tripExpenses()
    .filter((e) => filter === 'all' || e.category === filter)
    .sort(
      (a, b) =>
        (b.date || '').localeCompare(a.date || '') || (b.updatedAt || '').localeCompare(a.updatedAt || ''),
    );

  $('expenseHint').textContent = `${list.length} shown · ${tripExpenses().length} total`;
  renderDayBreakdown(list);
  const root = $('expenseList');
  if (!list.length) {
    root.innerHTML = `<div class="empty-list"><div class="empty-icon">${tripExpenses().length ? '⌕' : '＋'}</div><strong>${tripExpenses().length ? 'No matching expenses' : 'No expenses on this trip yet'}</strong><div>${tripExpenses().length ? 'Try another category filter.' : 'Add an expense or receipt to start your ledger.'}</div></div>`;
    return;
  }

  root.innerHTML = list
    .map((e) => {
      const payer = memberName(e.paidBy);
      const n = (e.participants || []).length;
      const splitLabel =
        e.splitMethod === 'none'
          ? 'not split'
          : e.splitMethod === 'items'
            ? `${e.lineItems?.length || 'multi'} lines`
            : e.splitMethod === 'custom'
              ? 'custom split'
              : `split ${n} ways`;
      const cat = esc(e.category);
      return `<article class="expense-card"><div class="expense-icon" data-category="${cat}">${catIcon[e.category] || '🧾'}</div><div><div class="expense-title">${esc(e.name)}</div><div class="expense-meta">${esc(dateLabel(e.date))} · ${cat} · ${esc(payer)} · ${splitLabel}${e.receipt ? ' · 📷' : ''}</div>${e.note ? `<div class="expense-meta">${esc(e.note)}</div>` : ''}</div><div class="expense-amount">${money(e.amount, e.currency)}<div class="expense-actions"><button type="button" class="text-btn" data-edit="${esc(e.id)}">Edit</button><button type="button" class="text-btn danger" data-delete="${esc(e.id)}">Delete</button></div></div></article>`;
    })
    .join('');

  root.querySelectorAll('[data-edit]').forEach((b) => {
    b.onclick = () => openExpense(b.dataset.edit);
  });
  root.querySelectorAll('[data-delete]').forEach((b) => {
    b.onclick = () => deleteExpense(b.dataset.delete);
  });
}

function participantIds() {
  return [...$('participantChoices').querySelectorAll('input:checked')].map((x) => x.value);
}

function divideCustomEqually() {
  const amount = Number($('expenseAmount').value) || 0;
  const ids = participantIds();
  if (!amount || amount <= 0) {
    showToast('Enter the expense total first.');
    return;
  }
  if (!ids.length) {
    showToast('Select who is in this split.');
    return;
  }
  const cents = Math.round(amount * 100);
  const base = Math.floor(cents / ids.length);
  let leftover = cents - base * ids.length;
  const root = $('customShares');
  ids.forEach((id) => {
    const extra = leftover > 0 ? 1 : 0;
    if (extra) leftover -= 1;
    const shareCents = base + extra;
    const input = root.querySelector(`input[data-member="${id}"]`);
    if (input) input.value = (shareCents / 100).toFixed(2);
  });
  updateSplitCheck();
}

function buildShareInputs(existing = null) {
  const root = $('customShares');
  root.replaceChildren();
  participantIds().forEach((id) => {
    const m = activeMembers().find((x) => x.id === id);
    const lab = document.createElement('label');
    lab.textContent = m?.name || 'Traveler';
    const input = document.createElement('input');
    input.type = 'number';
    input.min = '0';
    input.step = '0.01';
    input.inputMode = 'decimal';
    input.dataset.member = id;
    input.value = existing?.[id] ?? '';
    input.oninput = updateSplitCheck;
    root.append(lab, input);
  });
  updateSplitCheck();
}

function setHidden(id, hidden) {
  const el = $(id);
  if (el) el.hidden = hidden;
}

function readCustomShareInputs() {
  const out = {};
  $('customShares')?.querySelectorAll('input').forEach((x) => {
    out[x.dataset.member] = Number(x.value) || 0;
  });
  return out;
}

function customSharesTouched() {
  return Object.values(readCustomShareInputs()).some((v) => v > 0);
}

function syncPerPersonToggleLabel() {
  const btn = $('togglePerPersonSplitBtn');
  if (!btn) return;
  btn.textContent = perPersonSplitOpen ? 'Back to item lines' : 'Enter total per person';
  const details = $('splitMoreDetails');
  if (details && (perPersonSplitOpen || splitPayerOnly)) details.open = true;
}

export function updateSplitUI(existingShares = null) {
  const itemizing = hasFilledSplitLines();
  setHidden('perPersonSplitBlock', !perPersonSplitOpen);
  setHidden('splitCheck', perPersonSplitOpen);
  const itemize = $('splitItemizeDetails');
  if (itemize) itemize.hidden = perPersonSplitOpen;
  if (itemize && itemizing) itemize.open = true;
  syncPerPersonToggleLabel();
  if (perPersonSplitOpen) buildShareInputs(existingShares);
  else $('customShares')?.replaceChildren();
  if ($('itemsSplitBlock') && !perPersonSplitOpen) onSplitParticipantsChanged();
  if (!hasFilledSplitLines()) updateSplitCheck();
}

function inferSplitMode() {
  const ids = participantIds();
  const payer = $('expensePayer').value;
  if (splitPayerOnly && ids.length === 1 && ids[0] === payer) return 'none';
  if (hasFilledSplitLines()) return 'items';
  if (perPersonSplitOpen && customSharesTouched()) return 'custom';
  return 'equal';
}

function currentShareMap(method) {
  const amount = Number($('expenseAmount').value) || 0;
  const ids = participantIds();
  return shareMapForForm(method, amount, ids, $('expensePayer').value, readCustomShareInputs);
}

export function updateSplitCheck() {
  if (hasFilledSplitLines()) return;
  const amount = Number($('expenseAmount').value) || 0;
  const box = $('splitCheck');
  if (!box || box.hidden) return;
  if (splitPayerOnly) {
    box.textContent = 'Assigned to payer only — not split with the crew.';
    box.className = 'split-summary';
    return;
  }
  const ids = participantIds();
  if (!ids.length) {
    box.textContent = 'Choose at least one person to split this expense.';
    box.className = 'split-summary is-error';
    return;
  }
  if (perPersonSplitOpen) {
    const total = Object.values(readCustomShareInputs()).reduce((a, b) => a + b, 0);
    const diff = Math.round((amount - total) * 100) / 100;
    box.textContent = `Assigned ${money(total, $('expenseCurrency').value)}${amount ? ` · ${diff === 0 ? 'Matches total' : `${money(Math.abs(diff), $('expenseCurrency').value)} ${diff > 0 ? 'left' : 'over'}`}` : ''}`;
    box.className = `split-summary${amount && Math.abs(diff) > 0.009 ? ' is-error' : ''}`;
    return;
  }
  const each = amount / ids.length;
  if (amount) {
    box.textContent = `Even split · ${ids.length} people · ~${money(each, $('expenseCurrency').value)} each`;
    box.className = 'split-summary is-ok';
  } else {
    box.textContent = `Even split among ${ids.length} people`;
    box.className = 'split-summary';
  }
}

function setPayerOnlySplit() {
  const payer = $('expensePayer').value;
  if (!payer) return;
  splitPayerOnly = true;
  perPersonSplitOpen = false;
  setSplitLines(null);
  $('participantChoices')?.querySelectorAll('input').forEach((cb) => {
    cb.checked = cb.value === payer;
  });
  updateSplitUI();
}

function togglePerPersonSplit() {
  if (perPersonSplitOpen) {
    perPersonSplitOpen = false;
    splitPayerOnly = false;
    updateSplitUI();
    return;
  }
  perPersonSplitOpen = true;
  splitPayerOnly = false;
  setSplitLines(null);
  if ($('splitMoreDetails')) $('splitMoreDetails').open = true;
  updateSplitUI();
}

function buildParticipants(expense = null) {
  const members = activeMembers();
  const chosen = new Set(expense?.participants || members.map((m) => m.id));
  const root = $('participantChoices');
  root.replaceChildren();
  members.forEach((m) => {
    const lab = document.createElement('label');
    lab.className = 'participant-chip';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = m.id;
    cb.checked = chosen.has(m.id);
    cb.onchange = () => {
      if (participantIds().length !== 1 || participantIds()[0] !== $('expensePayer').value) {
        splitPayerOnly = false;
      }
      updateSplitUI();
    };
    lab.append(cb, document.createTextNode(m.name));
    root.append(lab);
  });
  updateSplitUI(expense?.splitMethod === 'custom' ? expense.shares : null);
}

function showReceipt(blob) {
  const img = document.createElement('img');
  img.alt = 'Receipt preview';
  img.src = URL.createObjectURL(blob);
  $('receiptPreview').replaceChildren(img);
  $('ocrBtn').disabled = false;
  $('removeReceiptBtn').hidden = false;
}

export function openExpense(id = null) {
  const trip = currentTrip();
  if (!trip) return;
  setEditingExpenseId(id);
  const e = id ? appState.expenses.find((x) => x.id === id) : null;
  setReceiptBlob(e?.receipt || null);

  $('expenseModalTitle').textContent = e ? 'Edit expense' : 'Add expense';
  $('saveExpenseBtn').textContent = e ? 'Save changes' : 'Save expense';
  $('expenseSubmitTop').textContent = e ? 'Save changes' : 'Save expense';
  $('expenseName').value = e?.name || '';
  $('expenseAmount').value = e?.amount ?? '';
  $('expenseCategory').value = e?.category || 'Food';
  fillCurrency($('expenseCurrency'), e?.currency || trip.currency);
  $('expenseRate').value = e?.rate ?? 1;
  renderRateHelp();
  $('expenseDate').value = e?.date || today();
  $('expenseNote').value = e?.note || '';
  $('expensePayer').innerHTML = activeMembers()
    .map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`)
    .join('');
  $('expensePayer').value = e?.paidBy || trip.selfMemberId || activeMembers()[0]?.id || '';
  perPersonSplitOpen = Boolean(e?.splitMethod === 'custom');
  splitPayerOnly = e?.splitMethod === 'none';
  if ($('splitMoreDetails')) $('splitMoreDetails').open = perPersonSplitOpen || splitPayerOnly;
  if ($('splitItemizeDetails')) {
    $('splitItemizeDetails').open = Boolean(e?.splitMethod === 'items' && e?.lineItems?.length);
  }
  if (e?.splitMethod === 'items' && e.lineItems?.length) setSplitLines(e.lineItems);
  else setSplitLines(null);
  $('receiptInput').value = '';
  $('ocrStatus').textContent = '';
  $('receiptPreview').replaceChildren();
  import('./receipt-items-ui.js').then((m) => m.setReceiptItems([]));
  if (receiptBlob) showReceipt(receiptBlob);
  buildParticipants(e);
  maybePrefillTripDefaultRate();
  showModal('expenseModal');
  $('expenseName').focus();
}

async function deleteExpense(id) {
  const e = appState.expenses.find((x) => x.id === id);
  if (!e) return;
  if (!confirm(`Delete “${e.name}” from this trip?`)) return;
  appState.expenses = appState.expenses.filter((x) => x.id !== id);
  try {
    await persist(appState);
    refreshApp();
    showToast('Expense deleted.');
  } catch {
    showToast('Could not delete this expense.');
  }
}

export function wireExpenseControls() {
  const openNew = () => openExpense();
  $('addExpenseBtn').onclick = openNew;
  const fab = $('addExpenseFab');
  if (fab) fab.onclick = openNew;
  $('filterCategory').onchange = () => {
    renderExpenses();
  };
  $('togglePerPersonSplitBtn')?.addEventListener('click', togglePerPersonSplit);
  $('payerOnlySplitBtn')?.addEventListener('click', setPayerOnlySplit);
  $('expensePayer')?.addEventListener('change', () => {
    if (splitPayerOnly) setPayerOnlySplit();
  });
  $('divideCustomEquallyBtn')?.addEventListener('click', divideCustomEqually);
  document.addEventListener('roamledger-split-lines-changed', () => {
    if (hasFilledSplitLines()) {
      perPersonSplitOpen = false;
      splitPayerOnly = false;
      if ($('splitItemizeDetails')) $('splitItemizeDetails').open = true;
      syncPerPersonToggleLabel();
      updateSplitUI();
    }
    updateSplitCheck();
  });
  $('expenseAmount').oninput = updateSplitCheck;
  $('expenseCurrency').onchange = async () => {
    if ($('expenseCurrency').value === currentTrip().currency) $('expenseRate').value = '1';
    else if (Number($('expenseRate').value) === 1) $('expenseRate').value = '';
    await tryQuietRate();
    renderRateHelp();
    updateSplitCheck();
  };
  $('useTripRateBtn')?.addEventListener('click', () => {
    maybePrefillTripDefaultRate();
    if (!tripDefaultRate(currentTrip(), $('expenseCurrency').value)) {
      showToast('Add Default rates in Trip settings first (example: EUR 1.08).');
    } else showToast('Applied trip default rate.');
    renderRateHelp();
  });
  $('expenseRate').oninput = () => {
    renderRateHelp();
    updateSplitCheck();
  };
  $('fetchRateBtn')?.addEventListener('click', () => applyFetchedRate());

  $('receiptInput').onchange = () => {
    const f = $('receiptInput').files?.[0];
    if (!f) return;
    if (!f.type.startsWith('image/')) {
      showToast('Choose an image file for the receipt.');
      return;
    }
    setReceiptBlob(f);
    showReceipt(f);
    $('ocrStatus').textContent = 'Receipt added. It will be stored with this expense.';
  };

  $('removeReceiptBtn').onclick = () => {
    setReceiptBlob(null);
    $('receiptInput').value = '';
    $('receiptPreview').replaceChildren();
    $('ocrBtn').disabled = true;
    $('removeReceiptBtn').hidden = true;
    $('ocrStatus').textContent = 'Receipt removed.';
    import('./receipt-items-ui.js').then((m) => m.setReceiptItems([]));
  };

  document.addEventListener('roamledger-apply-ocr-shares', (e) => {
    perPersonSplitOpen = true;
    splitPayerOnly = false;
    updateSplitUI(e.detail);
    updateSplitCheck();
  });

  $('expenseForm').onsubmit = async (ev) => {
    ev.preventDefault();
    const trip = currentTrip();
    const name = $('expenseName').value.trim();
    const amount = Number($('expenseAmount').value);
    const method = inferSplitMode();
    const ids = participantIds();
    const rate = Number($('expenseRate').value);

    if (!Number.isFinite(amount) || amount <= 0) {
      showToast('Enter an amount greater than zero.');
      return;
    }
    if (!Number.isFinite(rate) || rate <= 0) {
      showToast('Enter a conversion rate greater than zero.');
      return;
    }
    if (method !== 'none' && !ids.length) {
      showToast('Choose at least one person in the split.');
      return;
    }

    let lineItems = [];
    let shares = currentShareMap(method);
    let finalAmount = amount;
    if (method === 'items') {
      try {
        const computed = computeSplitFromLines(ids);
        shares = computed.shares;
        finalAmount = computed.total;
        lineItems = getSplitLines().filter((l) => l.label && l.amount > 0);
        $('expenseAmount').value = finalAmount.toFixed(2);
      } catch (err) {
        showToast(err.message || 'Fix the line items.');
        return;
      }
    }
    const sum = Object.values(shares).reduce((a, b) => a + b, 0);
    if (method === 'custom' && Math.abs(Math.round((sum - amount) * 100)) > 0) {
      showToast('Custom shares must add up exactly to the total.');
      return;
    }

    const old = editingExpenseId ? appState.expenses.find((x) => x.id === editingExpenseId) : null;
    const record = {
      ...(old || {}),
      id: old?.id || uid(),
      tripId: trip.id,
      name,
      amount: finalAmount,
      currency: $('expenseCurrency').value,
      rate,
      baseAmount: Math.round(finalAmount * rate * 100) / 100,
      category: $('expenseCategory').value,
      paidBy: $('expensePayer').value,
      date: $('expenseDate').value || today(),
      note: $('expenseNote').value.trim(),
      splitMethod: method,
      participants: method === 'none' ? [$('expensePayer').value] : ids,
      shares: method === 'custom' || method === 'items' ? shares : {},
      lineItems: method === 'items' ? lineItems : undefined,
      receipt: receiptBlob,
      updatedAt: new Date().toISOString(),
    };
    if (!old) record.createdAt = record.updatedAt;
    if (method !== 'items') delete record.lineItems;

    const index = appState.expenses.findIndex((x) => x.id === record.id);
    if (index < 0) appState.expenses.push(record);
    else appState.expenses[index] = record;

    try {
      await persist(appState);
      closeModal('expenseModal');
      refreshApp();
      showToast(old ? 'Expense updated.' : 'Expense saved.');
    } catch {
      showToast('Could not save this expense. Your browser storage may be full.');
    }
  };
}