import { uid } from './format.js';

function parseAmountToken(raw) {
  let v = String(raw).replace(/[ ,]/g, '');
  const comma = v.lastIndexOf(',');
  const dot = v.lastIndexOf('.');
  if (comma > dot) v = v.replace(/\./g, '').replace(',', '.');
  else v = v.replace(/,/g, '');
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function amountFromLine(line) {
  const matches = [
    ...line.matchAll(
      /(?:[$€£¥￥]\s*)?([0-9]{1,3}(?:[, ][0-9]{3})*(?:[.,][0-9]{2})|[0-9]+[.,][0-9]{2})\b/g,
    ),
  ];
  if (!matches.length) return null;
  return parseAmountToken(matches[matches.length - 1][1]);
}

export function classifyReceiptLine(line) {
  const lower = line.toLowerCase();
  if (/grand\s+total|amount\s+due|balance\s+due|^total\b|应付|合计|总额/.test(lower)) return 'total';
  if (/tax|gst|vat|sst|消费税|增值税|税费|税金/.test(lower)) return 'tax';
  if (/service\s*charge|service\s*fee|gratuity|tip|服务费|服务費/.test(lower)) return 'service';
  return 'item';
}

/** @returns {{ id: string, label: string, amount: number, kind: string, included: boolean, memberIds: string[], feeSplit: string }[]} */
export function parseReceiptItems(text) {
  const lines = text
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
  const items = [];
  for (const line of lines) {
    const kind = classifyReceiptLine(line);
    const amount = amountFromLine(line);
    if (amount === null) continue;
    if (kind === 'total') continue;
    items.push({
      id: uid(),
      label: line.length > 80 ? `${line.slice(0, 77)}…` : line,
      amount,
      kind,
      included: kind === 'item',
      memberIds: [],
      feeSplit: 'proportional',
    });
  }
  return items;
}

export function parseTotalFromReceipt(text) {
  const lines = text
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
  const totalLines = lines.filter((x) => classifyReceiptLine(x) === 'total' || /\btotal\b/i.test(x));
  for (const line of [...totalLines.reverse(), ...lines.slice().reverse()]) {
    const n = amountFromLine(line);
    if (n !== null) return n;
  }
  return null;
}

/**
 * @param {ReturnType<typeof parseReceiptItems>} items
 * @param {string[]} tripMemberIds active expense participants
 */
export function sharesFromReceiptItems(items, tripMemberIds) {
  const ids = tripMemberIds.filter(Boolean);
  if (!ids.length) throw new Error('Choose who is on this expense first.');
  const sub = Object.fromEntries(ids.map((id) => [id, 0]));
  const included = items.filter((i) => i.included);

  const itemLines = included.filter((i) => i.kind === 'item');
  const feeLines = included.filter((i) => i.kind === 'tax' || i.kind === 'service');

  for (const line of itemLines) {
    if (!line.memberIds?.length) continue;
    const assign = line.memberIds.filter((id) => ids.includes(id));
    if (!assign.length) continue;
    const cents = Math.round(line.amount * 100);
    const base = Math.floor(cents / assign.length);
    const extra = cents % assign.length;
    assign.forEach((id, i) => {
      sub[id] += (base + (i < extra ? 1 : 0)) / 100;
    });
  }

  const itemsSubtotal = Object.values(sub).reduce((a, b) => a + b, 0);
  for (const fee of feeLines) {
    const mode = fee.feeSplit || 'proportional';
    const cents = Math.round(fee.amount * 100);
    if (mode === 'equal') {
      const base = Math.floor(cents / ids.length);
      const extra = cents % ids.length;
      ids.forEach((id, i) => {
        sub[id] += (base + (i < extra ? 1 : 0)) / 100;
      });
    } else if (itemsSubtotal > 0.009) {
      ids.forEach((id) => {
        const share = sub[id] / itemsSubtotal;
        sub[id] += Math.round(fee.amount * share * 100) / 100;
      });
    } else {
      const base = Math.floor(cents / ids.length);
      const extra = cents % ids.length;
      ids.forEach((id, i) => {
        sub[id] += (base + (i < extra ? 1 : 0)) / 100;
      });
    }
  }

  const total = Math.round(Object.values(sub).reduce((a, b) => a + b, 0) * 100) / 100;
  return { shares: sub, total };
}