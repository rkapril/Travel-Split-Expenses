import { persist } from './db.js';
import { $, showModal, closeModal, showToast } from './dom.js';
import { uid } from './format.js';
import { fillCurrency, updateCurrencyFromDestination } from './currency.js';
import {
  appState,
  currentTrip,
  currentTripId,
  setCurrentTripId,
  setEditingTripId,
  editingTripId,
} from './state.js';
import { setShareEditingTripId, refreshSharePanel, onActiveTripChanged } from './group-sync.js';
import { resolveExchangeRate, formatFxDefaultsInput, parseFxDefaultsInput } from './rates.js';
import {
  loadCrewDraft,
  applyCrewDraftToTrip,
  renderTripCrewEditor,
  wireTripCrewEditor,
  focusTripCrewAdd,
  quickAddMember,
} from './crew-editor.js';

async function migrateExpensesToSettleCurrency(tripId, newCurrency, fxDefaults) {
  const list = appState.expenses.filter((x) => x.tripId === tripId);
  let failed = 0;
  for (const e of list) {
    if (e.currency === newCurrency) {
      e.rate = 1;
      e.baseAmount = Math.round(Number(e.amount) * 100) / 100;
      continue;
    }
    try {
      const { rate } = await resolveExchangeRate(e.currency, newCurrency, fxDefaults);
      e.rate = rate;
      e.baseAmount = Math.round(Number(e.amount) * rate * 100) / 100;
    } catch {
      failed += 1;
    }
  }
  return { total: list.length, failed };
}

export function openTrip(id = null) {
  setEditingTripId(id);
  const t = id ? appState.trips.find((x) => x.id === id) : null;
  $('tripModalTitle').textContent = t ? 'Trip settings' : 'Create a trip';
  $('tripSubmitTop').textContent = t ? 'Save trip' : 'Create trip';
  $('tripNameInput').value = t?.name || '';
  $('tripDestinationInput').value = t?.destination || '';
  $('tripBudgetInput').value = t?.budget || '';
  fillCurrency($('tripCurrencyInput'), t?.currency || 'USD');
  if ($('tripFxDefaultsInput')) {
    $('tripFxDefaultsInput').value = formatFxDefaultsInput(t?.fxDefaults);
  }
  loadCrewDraft(t);
  renderTripCrewEditor();
  setShareEditingTripId(t?.id ?? null);
  refreshSharePanel();
  if ($('tripShareNewHint')) $('tripShareNewHint').hidden = Boolean(t?.id);
  showModal('tripModal');
  if (t) $('tripNameInput').focus();
  else focusTripCrewAdd();
}

export function openQuickAddCrew() {
  const trip = currentTrip();
  if (!trip) {
    showToast('Create a trip first.');
    return;
  }
  $('quickCrewNameInput').value = '';
  showModal('addCrewModal');
  $('quickCrewNameInput').focus();
}

export function wireTripControls(render) {
  wireTripCrewEditor();
  $('tripDestinationInput').oninput = updateCurrencyFromDestination;

  $('newTripBtn').onclick = () => openTrip();
  $('emptyNewTrip').onclick = () => openTrip();
  $('editTripBtn').onclick = () => openTrip(currentTripId);
  $('crewEditBtn').onclick = () => openTrip(currentTripId);
  $('quickAddCrewBtn')?.addEventListener('click', () => openQuickAddCrew());
  $('addCrewForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const trip = currentTrip();
    if (!trip) return;
    try {
      quickAddMember(trip, $('quickCrewNameInput').value);
      await persist(appState);
      closeModal('addCrewModal');
      render();
      showToast('Traveler added.');
    } catch (err) {
      showToast(err.message || 'Could not add.');
    }
  });

  $('tripSelect').onchange = (e) => {
    setCurrentTripId(e.target.value);
    render();
    onActiveTripChanged();
  };

  $('tripForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      let trip = editingTripId
        ? appState.trips.find((t) => t.id === editingTripId)
        : {
            id: uid(),
            name: '',
            destination: '',
            currency: 'USD',
            budget: 0,
            members: [],
            selfMemberId: null,
          };

      trip.name = $('tripNameInput').value.trim();
      trip.destination = $('tripDestinationInput').value.trim();
      const nextCurrency = $('tripCurrencyInput').value;
      const oldCurrency = trip.currency;
      const hasExpenses = appState.expenses.some((x) => x.tripId === trip.id);
      if (editingTripId && oldCurrency !== nextCurrency && hasExpenses) {
        const ok = confirm(
          `Change settle-up currency from ${oldCurrency} to ${nextCurrency}?\n\n` +
            'Existing expenses will be converted using fetched or updated rates. ' +
            'Check each expense afterward (use your bank rate for payback if needed).',
        );
        if (!ok) return;
        trip.fxDefaults = parseFxDefaultsInput($('tripFxDefaultsInput')?.value);
        trip.currency = nextCurrency;
        const { failed } = await migrateExpensesToSettleCurrency(
          trip.id,
          nextCurrency,
          trip.fxDefaults,
        );
        if (failed) {
          showToast(
            `Settle-up is now ${nextCurrency}. Update conversion rates on ${failed} expense(s) manually.`,
          );
        } else {
          showToast(`Settle-up currency is now ${nextCurrency}.`);
        }
      } else {
        trip.currency = nextCurrency;
      }
      trip.fxDefaults = parseFxDefaultsInput($('tripFxDefaultsInput')?.value);
      trip.budget = Number($('tripBudgetInput').value) || 0;
      applyCrewDraftToTrip(trip);
      const isNew = !editingTripId;
      if (isNew) appState.trips.push(trip);
      setCurrentTripId(trip.id);
      setEditingTripId(null);
      await persist(appState);
      closeModal('tripModal');
      render();
      showToast(isNew ? 'Trip created.' : 'Trip saved.');
    } catch (err) {
      showToast(err.message || 'Could not save trip.');
    }
  };
}