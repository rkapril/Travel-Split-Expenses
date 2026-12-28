/** 1 unit of `from` = `rate` units of `to` (e.g. EUR→USD: 1.08). */

function cacheKey(from, to) {
  return `roamledger-fx-${from}-${to}`;
}

export function getCachedRate(from, to) {
  try {
    const raw = localStorage.getItem(cacheKey(from, to));
    if (!raw) return null;
    const { rate, at } = JSON.parse(raw);
    if (!Number.isFinite(rate) || rate <= 0) return null;
    return { rate, at };
  } catch {
    return null;
  }
}

function setCachedRate(from, to, rate) {
  localStorage.setItem(
    cacheKey(from, to),
    JSON.stringify({ rate, at: new Date().toISOString() }),
  );
}

async function fetchFrankfurter(from, to) {
  const url = `https://api.frankfurter.dev/v1/latest?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('frankfurter');
  const data = await res.json();
  const rate = data?.rates?.[to];
  if (!Number.isFinite(rate) || rate <= 0) throw new Error('frankfurter');
  return rate;
}

async function fetchOpenErApi(from, to) {
  const res = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(from)}`);
  if (!res.ok) throw new Error('er-api');
  const data = await res.json();
  const rate = data?.rates?.[to];
  if (!Number.isFinite(rate) || rate <= 0) throw new Error('er-api');
  return rate;
}

async function fetchLiveRate(from, to) {
  let lastErr;
  for (const fn of [fetchFrankfurter, fetchOpenErApi]) {
    try {
      const rate = await fn(from, to);
      setCachedRate(from, to, rate);
      return rate;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('live');
}

/** @param {Record<string, number> | undefined} tripFxDefaults currency code → trip-currency per 1 unit */
export async function resolveExchangeRate(from, to, tripFxDefaults) {
  const f = String(from || '').toUpperCase();
  const t = String(to || '').toUpperCase();
  if (f === t) return { rate: 1, source: 'same' };

  try {
    const rate = await fetchLiveRate(f, t);
    return { rate, source: 'live' };
  } catch {
    const cached = getCachedRate(f, t);
    if (cached) return { rate: cached.rate, source: 'cache', cachedAt: cached.at };

    const preset = tripFxDefaults?.[f];
    if (Number.isFinite(preset) && preset > 0) {
      return { rate: preset, source: 'trip-default' };
    }

    throw new Error('No rate available. Add a trip default or enter manually.');
  }
}

export function formatFxDefaultsInput(defaults) {
  if (!defaults || typeof defaults !== 'object') return '';
  return Object.entries(defaults)
    .map(([code, rate]) => `${code} ${rate}`)
    .join('\n');
}

/** Parse lines like `EUR 1.08` → { EUR: 1.08 } */
export function parseFxDefaultsInput(text) {
  const out = {};
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = line.trim().match(/^([A-Za-z]{3})\s*[=: ]?\s*([0-9]*\.?[0-9]+)$/);
    if (!m) continue;
    const n = Number(m[2]);
    if (Number.isFinite(n) && n > 0) out[m[1].toUpperCase()] = n;
  }
  return out;
}

export function tripDefaultRate(trip, expenseCurrency) {
  const code = String(expenseCurrency || '').toUpperCase();
  const r = trip?.fxDefaults?.[code];
  return Number.isFinite(r) && r > 0 ? r : null;
}

export function manualRateHint(from, to) {
  const f = String(from || '').toUpperCase();
  const t = String(to || '').toUpperCase();
  return `Type how much ${t} you get for 1 ${f} (from your bank or card app).`;
}