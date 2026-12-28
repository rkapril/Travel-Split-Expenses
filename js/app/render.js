import { STORAGE_ACTIVE_TRIP } from './constants.js';
import { $ } from './dom.js';
import { esc, money } from './format.js';
import { getShares } from './splits.js';
import { renderExpenses } from './expenses.js';
import { updateGroupBanner } from './group-sync.js';
import {
  appState,
  currentTripId,
  setCurrentTripId,
  currentTrip,
  activeMembers,
  tripExpenses,
  memberName,
} from './state.js';

export function render() {
  const trips = appState.trips;
  $('emptyState').hidden = trips.length > 0;
  $('dashboard').hidden = trips.length === 0;
  if (!trips.length) {
    $('tripSelect').replaceChildren();
    return;
  }

  let tripId = currentTripId;
  if (!trips.some((t) => t.id === tripId)) {
    tripId = trips[0].id;
    setCurrentTripId(tripId);
  }
  localStorage.setItem(STORAGE_ACTIVE_TRIP, tripId);

  const trip = trips.find((t) => t.id === tripId);
  $('tripSelect').innerHTML = trips.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('');
  $('tripSelect').value = tripId;
  $('tripTitle').textContent = trip.name;
  $('tripSubtitle').textContent = [trip.destination, trip.currency].filter(Boolean).join(' · ');

  renderStats();
  renderExpenses();
  renderCrew();
  renderPayers();
  updateGroupBanner();
}

function renderStats() {
  const trip = currentTrip();
  const expenses = tripExpenses();
  const total = expenses.reduce(
    (s, e) => s + Number(e.baseAmount ?? Number(e.amount) * (Number(e.rate) || 1)),
    0,
  );
  const self = trip.selfMemberId || activeMembers(trip)[0]?.id;
  const own = expenses.reduce(
    (s, e) => s + Number(getShares(e)[self] || 0) * (Number(e.rate) || 1),
    0,
  );

  $('totalSpent').textContent = money(total, trip.currency);
  $('yourShare').textContent = money(own, trip.currency);
  $('expenseCount').textContent = `${expenses.length} expense${expenses.length === 1 ? '' : 's'} recorded`;

  if (Number(trip.budget) > 0) {
    const remaining = Number(trip.budget) - total;
    const percent = Math.min(100, Math.max(0, (total / Number(trip.budget)) * 100));
    $('budgetLeft').textContent = money(remaining, trip.currency);
    $('budgetLeft').classList.toggle('over-budget', remaining < 0);
    $('budgetStat')?.classList.toggle('over-budget-wrap', remaining < 0);
    $('budgetProgress').style.width = `${percent}%`;
    $('budgetCaption').textContent = `${percent.toFixed(0)}% used of ${money(trip.budget, trip.currency)}`;
  } else {
    $('budgetLeft').textContent = 'Not set';
    $('budgetProgress').style.width = '0%';
    $('budgetCaption').textContent = 'Set a budget in trip settings';
    $('budgetStat')?.classList.remove('over-budget-wrap');
  }
}

function renderCrew() {
  const trip = currentTrip();
  const members = activeMembers(trip);
  $('crewCount').textContent = `${members.length} traveler${members.length === 1 ? '' : 's'}`;
  $('crewList').innerHTML = members.length
    ? members
        .map(
          (m) =>
            `<div class="crew-person"><div class="crew-name"><span class="avatar">${esc(
              m.name
                .trim()
                .split(/\s+/)
                .map((x) => x[0])
                .join('')
                .slice(0, 2)
                .toUpperCase(),
            )}</span><span>${esc(m.name)}${m.id === trip.selfMemberId ? ' <small>· you</small>' : ''}</span></div></div>`,
        )
        .join('')
    : '<div class="empty-list">No active travelers</div>';
}

function renderPayers() {
  const trip = currentTrip();
  const net = {};
  activeMembers(trip).forEach((m) => {
    net[m.id] = 0;
  });
  tripExpenses().forEach((e) => {
    const rate = Number(e.rate) || 1;
    const total = Number(e.baseAmount ?? Number(e.amount) * rate);
    net[e.paidBy] = (net[e.paidBy] || 0) + total;
    Object.entries(getShares(e)).forEach(([id, share]) => {
      net[id] = (net[id] || 0) - Number(share) * rate;
    });
  });

  const root = $('payerSummary');
  root.replaceChildren();
  const rows = Object.entries(net);
  if (!rows.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-list';
    empty.textContent = 'Balances will show here';
    root.append(empty);
    return;
  }

  rows.forEach(([id, value]) => {
    const amount = Math.round(value * 100) / 100;
    const statusKey = amount > 0.009 ? 'gets' : amount < -0.009 ? 'owes' : 'settled';
    const row = document.createElement('div');
    row.className = 'payer-row';
    const name = document.createElement('span');
    name.textContent = memberName(id) + (id === trip.selfMemberId ? ' · you' : '');
    const pill = document.createElement('span');
    const pillClass =
      statusKey === 'gets' ? 'balance-positive' : statusKey === 'owes' ? 'balance-negative' : 'balance-settled';
    pill.className = `balance-pill ${pillClass}`;
    if (statusKey === 'settled') pill.textContent = 'Settled';
    else if (statusKey === 'gets') pill.textContent = `Gets ${money(Math.abs(amount), trip.currency)}`;
    else pill.textContent = `Owes ${money(Math.abs(amount), trip.currency)}`;
    row.append(name, pill);
    root.append(row);
  });
}