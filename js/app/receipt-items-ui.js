import { $ } from './dom.js';
import { money } from './format.js';
import { activeMembers } from './state.js';
import { setSplitLines } from './split-lines-ui.js';
import { uid } from './format.js';

/** @type {import('./receipt-parse.js').parseReceiptItems extends (...args: any) => infer R ? R : never} */
let receiptItems = [];

export function getReceiptItems() {
  return receiptItems;
}

export function setReceiptItems(items) {
  receiptItems = items || [];
  renderReceiptItemsPanel();
}

function renderReceiptItemsPanel() {
  const root = $('ocrItemsPanel');
  if (!root) return;
  if (!receiptItems.length) {
    root.hidden = true;
    root.replaceChildren();
    return;
  }
  root.hidden = false;
  const members = activeMembers();
  root.innerHTML = `
    <div class="ocr-items-head">
      <strong>Receipt lines</strong>
      <span>Assign items to people. Tax/service follow each line’s rule.</span>
    </div>
    <div class="ocr-items-list"></div>
    <button type="button" class="btn btn-primary ocr-apply-btn" id="applyOcrItemsBtn">Apply to split</button>
  `;
  const list = root.querySelector('.ocr-items-list');
  receiptItems.forEach((item) => {
    const row = document.createElement('div');
    row.className = 'ocr-item-row';
    row.dataset.id = item.id;
    const kindLabel =
      item.kind === 'tax' ? 'Tax' : item.kind === 'service' ? 'Service' : 'Item';
    const feeCtl =
      item.kind === 'tax' || item.kind === 'service'
        ? `<label class="ocr-fee-split">Split
          <select data-fee-split>
            <option value="proportional">By food share</option>
            <option value="equal">Equally</option>
          </select></label>`
        : '';
    row.innerHTML = `
      <label class="ocr-item-check"><input type="checkbox" data-included ${item.included ? 'checked' : ''}></label>
      <div class="ocr-item-body">
        <div class="ocr-item-label"><span class="ocr-kind">${kindLabel}</span> ${item.label}</div>
        <div class="ocr-item-amt">${money(item.amount, $('expenseCurrency').value)}</div>
        ${item.kind === 'item' ? `<div class="ocr-item-people" data-people></div>` : feeCtl}
      </div>
    `;
    list.append(row);
    const peopleRoot = row.querySelector('[data-people]');
    if (peopleRoot && members.length) {
      members.forEach((m) => {
        const lab = document.createElement('label');
        lab.className = 'participant-chip';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = m.id;
        cb.checked = item.memberIds.includes(m.id);
        cb.onchange = () => {
          item.memberIds = [...peopleRoot.querySelectorAll('input:checked')].map((x) => x.value);
        };
        lab.append(cb, document.createTextNode(m.name));
        peopleRoot.append(lab);
      });
    }
    row.querySelector('[data-included]').onchange = (e) => {
      item.included = e.target.checked;
    };
    const feeSel = row.querySelector('[data-fee-split]');
    if (feeSel) {
      feeSel.value = item.feeSplit;
      feeSel.onchange = (e) => {
        item.feeSplit = e.target.value;
      };
    }
  });

  $('applyOcrItemsBtn').onclick = () => {
    try {
      const participantIds = [...$('participantChoices').querySelectorAll('input:checked')].map((x) => x.value);
      const rows = receiptItems
        .filter((i) => i.included && i.kind === 'item' && i.amount > 0)
        .map((i) => ({
          id: i.id || uid(),
          label: i.label,
          amount: i.amount,
          memberIds: (i.memberIds.length ? i.memberIds : participantIds).filter((id) =>
            participantIds.includes(id),
          ),
        }));
      if (!rows.length) throw new Error('No item lines to apply.');
      setSplitLines(rows);
      document.dispatchEvent(new CustomEvent('roamledger-split-lines-changed'));
      const total = rows.reduce((s, r) => s + r.amount, 0);
      $('expenseAmount').value = total.toFixed(2);
      $('ocrStatus').textContent = `Applied ${rows.length} lines → ${money(total, $('expenseCurrency').value)}.`;
    } catch (err) {
      $('ocrStatus').textContent = err.message || 'Could not apply lines.';
    }
  };
}