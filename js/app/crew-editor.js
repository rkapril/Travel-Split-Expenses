import { $, showToast } from './dom.js';
import { uid } from './format.js';
import { activeMembers } from './state.js';

/** @typedef {{ id: string, name: string, isSelf: boolean }} CrewDraftRow */

/** @type {CrewDraftRow[]} */
let draft = [];

export function getCrewDraft() {
  return draft.map((r) => ({ ...r, name: r.name.trim() })).filter((r) => r.name);
}

export function loadCrewDraft(trip) {
  if (!trip?.members?.length) {
    const id = uid();
    draft = [{ id, name: 'Me', isSelf: true }];
    return;
  }
  const members = trip.members.filter((m) => m.active !== false);
  draft = members.map((m) => ({
    id: m.id,
    name: m.name,
    isSelf: m.id === trip.selfMemberId,
  }));
  if (!draft.some((r) => r.isSelf) && draft.length) draft[0].isSelf = true;
}

export function applyCrewDraftToTrip(trip) {
  const rows = getCrewDraft();
  if (!rows.length) throw new Error('Add at least one traveler.');

  const old = trip.members || [];
  const next = rows.map((row) => {
    const hit =
      old.find((m) => m.id === row.id) ||
      old.find((m) => m.name.toLowerCase() === row.name.toLowerCase());
    return hit
      ? { ...hit, name: row.name, active: true }
      : { id: row.id || uid(), name: row.name, active: true };
  });

  const kept = new Set(next.map((m) => m.id));
  old.forEach((m) => {
    if (!kept.has(m.id)) next.push({ ...m, active: false });
  });

  trip.members = next;
  const self = rows.find((r) => r.isSelf);
  trip.selfMemberId =
    next.find((m) => m.id === self?.id)?.id ||
    next.find((m) => m.name.toLowerCase() === self?.name.toLowerCase())?.id ||
    next[0]?.id ||
    null;
}

function addDraftRow(name) {
  const n = name.trim();
  if (!n) {
    showToast('Type a name first.');
    return false;
  }
  if (draft.some((r) => r.name.trim().toLowerCase() === n.toLowerCase())) {
    showToast('That person is already on the trip.');
    return false;
  }
  draft.push({ id: uid(), name: n, isSelf: draft.length === 0 });
  return true;
}

export function renderTripCrewEditor() {
  const root = $('tripCrewEditor');
  if (!root) return;
  root.replaceChildren();

  draft.forEach((row, index) => {
    const el = document.createElement('div');
    el.className = 'trip-crew-row';

    const name = document.createElement('input');
    name.type = 'text';
    name.className = 'trip-crew-name';
    name.value = row.name;
    name.placeholder = 'Name';
    name.maxLength = 60;
    name.autocomplete = 'name';
    name.oninput = () => {
      row.name = name.value;
    };

    const meBtn = document.createElement('button');
    meBtn.type = 'button';
    meBtn.className = `trip-crew-me${row.isSelf ? ' is-self' : ''}`;
    meBtn.textContent = row.isSelf ? 'You' : 'Mark you';
    meBtn.title = 'This device is this person';
    meBtn.onclick = () => {
      draft.forEach((r) => {
        r.isSelf = false;
      });
      row.isSelf = true;
      renderTripCrewEditor();
    };

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'text-btn danger trip-crew-remove';
    remove.setAttribute('aria-label', `Remove ${row.name}`);
    remove.textContent = '×';
    remove.disabled = draft.length <= 1;
    remove.onclick = () => {
      draft.splice(index, 1);
      if (!draft.some((r) => r.isSelf) && draft.length) draft[0].isSelf = true;
      renderTripCrewEditor();
    };

    el.append(name, meBtn, remove);
    root.append(el);
  });
}

export function wireTripCrewEditor() {
  const add = () => {
    const input = $('tripCrewAddInput');
    if (!input) return;
    if (addDraftRow(input.value)) {
      input.value = '';
      renderTripCrewEditor();
      input.focus();
    }
  };
  $('tripCrewAddBtn')?.addEventListener('click', add);
  $('tripCrewAddInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      add();
    }
  });
}

export function focusTripCrewAdd() {
  $('tripCrewAddInput')?.focus();
}

/** @param {import('./state.js').Trip} trip */
export function quickAddMember(trip, name) {
  const n = name.trim();
  if (!n) throw new Error('Enter a name.');
  const members = trip.members || [];
  if (
    members.some((m) => m.active !== false && m.name.toLowerCase() === n.toLowerCase())
  ) {
    throw new Error('Already on this trip.');
  }
  members.push({ id: uid(), name: n, active: true });
  trip.members = members;
  if (!trip.selfMemberId) trip.selfMemberId = members.find((m) => m.active !== false)?.id ?? null;
}

export function memberCountLabel(trip) {
  const n = activeMembers(trip).length;
  return `${n} traveler${n === 1 ? '' : 's'}`;
}