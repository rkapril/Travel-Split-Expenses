/** @typedef {{ id: string, name: string, active?: boolean }} Member */
/** @typedef {{ id: string, name: string, destination?: string, currency: string, budget: number, members: Member[], selfMemberId: string | null }} Trip */
/** @typedef {{ id: string, label: string, amount: number, memberIds: string[] }} ExpenseLineItem */
/** @typedef {{ id: string, tripId: string, name: string, amount: number, currency: string, rate: number, baseAmount?: number, category: string, paidBy: string, date: string, note: string, splitMethod: string, participants: string[], shares: Record<string, number>, lineItems?: ExpenseLineItem[], receipt?: Blob, createdAt?: string, updatedAt?: string }} Expense */

/** @type {{ trips: Trip[], expenses: Expense[] }} */
export const appState = {
  trips: [],
  expenses: [],
};

export let currentTripId = null;
export let editingExpenseId = null;
export let editingTripId = null;
export let receiptBlob = null;

export function setCurrentTripId(id) {
  currentTripId = id;
}

export function setEditingExpenseId(id) {
  editingExpenseId = id;
}

export function setEditingTripId(id) {
  editingTripId = id;
}

export function setReceiptBlob(blob) {
  receiptBlob = blob;
}

export function currentTrip() {
  return appState.trips.find((t) => t.id === currentTripId) || null;
}

export function activeMembers(trip = currentTrip()) {
  return trip ? (trip.members || []).filter((m) => m.active !== false) : [];
}

export function tripExpenses() {
  return appState.expenses.filter((e) => e.tripId === currentTripId);
}

export function memberName(id) {
  const m = currentTrip()?.members?.find((x) => x.id === id);
  return m?.name || 'Removed traveler';
}