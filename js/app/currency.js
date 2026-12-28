import { currencies, destinationCurrencyMap } from './constants.js';
import { currencyLabel } from './format.js';
import { $ } from './dom.js';

export function fillCurrency(select, value) {
  select.innerHTML = currencies
    .map((c) => `<option value="${c}">${currencyLabel(c)}</option>`)
    .join('');
  select.value = currencies.includes(value) ? value : 'USD';
}

export function inferCurrency(destination) {
  const text = ` ${String(destination || '')
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .trim()} `;
  for (const [currency, names] of destinationCurrencyMap) {
    if (names.some((name) => text.includes(` ${name} `))) return currency;
  }
  return null;
}

export function updateCurrencyFromDestination() {
  const currency = inferCurrency($('tripDestinationInput').value);
  $('destinationCurrencyHint').textContent = currency
    ? `Suggested ${currencyLabel(currency)} from destination. You can change it.`
    : 'No destination match; choose a currency manually.';
  if (currency) $('tripCurrencyInput').value = currency;
}