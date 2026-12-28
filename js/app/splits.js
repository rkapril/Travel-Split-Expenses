/**
 * @param {import('./state.js').Expense} expense
 * @returns {Record<string, number>}
 */
export function getShares(expense) {
  if (expense.splitMethod === 'none') {
    return { [expense.paidBy]: Number(expense.amount) };
  }
  if (expense.splitMethod === 'custom' || expense.splitMethod === 'items') {
    return expense.shares || {};
  }
  const ids = expense.participants || [];
  if (!ids.length) return {};
  const cents = Math.round(Number(expense.amount) * 100);
  const base = Math.floor(cents / ids.length);
  const extra = cents % ids.length;
  return Object.fromEntries(ids.map((id, i) => [id, (base + (i < extra ? 1 : 0)) / 100]));
}

/**
 * @param {string} mode
 * @param {number} amount
 * @param {string[]} ids
 * @param {string} payerId
 * @param {() => Record<string, number>} readCustomShares
 */
export function shareMapForForm(mode, amount, ids, payerId, readCustomShares) {
  if (mode === 'none') return { [payerId]: amount };
  if (mode === 'custom') return readCustomShares();
  if (!ids.length) return {};
  const cents = Math.round(amount * 100);
  const q = Math.floor(cents / ids.length);
  const extra = cents % ids.length;
  return Object.fromEntries(ids.map((id, i) => [id, (q + (i < extra ? 1 : 0)) / 100]));
}