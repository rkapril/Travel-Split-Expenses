import { appState } from './state.js';

export async function expenseForExport(expense) {
  let receiptData = null;
  if (expense.receipt) {
    receiptData = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(expense.receipt);
    });
  }
  const { receipt, ...rest } = expense;
  return { ...rest, receiptData };
}

/** Snapshot for one shared trip (server). */
export async function buildTripSnapshot(tripId) {
  const trip = appState.trips.find((t) => t.id === tripId);
  if (!trip) throw new Error('Trip not found.');
  const expenses = [];
  for (const e of appState.expenses.filter((x) => x.tripId === tripId)) {
    expenses.push(await expenseForExport(e));
  }
  return {
    format: 'roamledger-trip',
    version: 1,
    exportedAt: new Date().toISOString(),
    trip,
    expenses,
  };
}

export function validateTripSnapshot(data) {
  return data && data.format === 'roamledger-trip' && data.trip && Array.isArray(data.expenses);
}

async function importExpenseRows(rows, tripId) {
  const out = [];
  for (const e of rows) {
    let receipt = null;
    if (e.receiptData) {
      try {
        receipt = await (await fetch(e.receiptData)).blob();
      } catch {
        receipt = null;
      }
    }
    const { receiptData, ...rest } = e;
    out.push({ ...rest, tripId, receipt });
  }
  return out;
}

/** Replace one trip + its expenses in local state. */
export async function applyTripSnapshot(data) {
  if (!validateTripSnapshot(data)) throw new Error('Invalid trip snapshot.');
  const trip = data.trip;
  const tripId = trip.id;
  const idx = appState.trips.findIndex((t) => t.id === tripId);
  const savedGroup = idx >= 0 ? appState.trips[idx].group : trip.group;
  if (savedGroup) trip.group = savedGroup;
  if (idx >= 0) appState.trips[idx] = trip;
  else appState.trips.push(trip);
  const imported = await importExpenseRows(data.expenses, tripId);
  appState.expenses = appState.expenses.filter((e) => e.tripId !== tripId).concat(imported);
}