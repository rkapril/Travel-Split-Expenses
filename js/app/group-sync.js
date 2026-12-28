import { persist } from './db.js';
import { appState, currentTrip, currentTripId, setCurrentTripId } from './state.js';
import { $, showModal, closeModal, showToast } from './dom.js';
import { buildTripSnapshot, applyTripSnapshot } from './ledger-io.js';
import { refreshApp } from './refresh.js';
import { fetchWithTimeout } from './fetch-timeout.js';

const KEY_API_BASE = 'roamledger-api-base';
const POLL_MS = 8000;
const FETCH_TIMEOUT_MS = 20000;

let skipGroupPush = false;
const PUSH_DELAY_MS = 350;

let pollTimer;
let pushing = false;
let bannerState = 'idle';

export function apiBase() {
  const raw = (localStorage.getItem(KEY_API_BASE) || '').trim().replace(/\/$/, '');
  if (!raw) return '';
  if (typeof location !== 'undefined') {
    if (location.pathname.includes('/trip') || location.hostname.endsWith('.ts.net')) {
      return '';
    }
  }
  return raw;
}

/** '' at site root (local dev); '/trip' when deployed under /trip/ */
export function appRoot() {
  const { pathname } = location;
  const idx = pathname.indexOf('/trip');
  if (idx !== -1) return pathname.slice(0, idx + 5);
  return '';
}

function groupUrl(path) {
  let external = apiBase();
  const p = path.startsWith('/') ? path : `/${path}`;
  // Stale dev URL breaks join on production.
  if (external && typeof location !== 'undefined' && location.pathname.includes('/trip')) {
    external = '';
  }
  if (external) return `${external}${p}`;
  // App UI is under /trip/; API stays at /api/* (Tailscale Serve + Caddy on 127.0.0.1:80).
  if (p.startsWith('/api/') || p === '/api') return p;
  return `${appRoot()}${p}`;
}

export function tripIsShared(trip = currentTrip()) {
  return Boolean(trip?.group?.joinCode && trip?.group?.roomToken);
}

function sharedTrips() {
  return appState.trips.filter((t) => tripIsShared(t));
}

async function persistAfterServerMerge(data) {
  skipGroupPush = true;
  try {
    await persist(data);
  } finally {
    skipGroupPush = false;
  }
}

function groupHeaders(trip) {
  return {
    Authorization: `Bearer ${trip.group.roomToken}`,
    'Content-Type': 'application/json',
  };
}

function setBannerState(state, detail = '') {
  bannerState = state;
  updateGroupBanner(detail);
}

export async function pushSharedTrip(tripId = currentTripId) {
  const trip = appState.trips.find((t) => t.id === tripId);
  if (!trip?.group?.roomToken) return;
  if (!navigator.onLine) {
    setBannerState('offline');
    return;
  }
  if (pushing) return;
  pushing = true;
  setBannerState('saving');
  try {
    const body = await buildTripSnapshot(tripId);
    body.revision = trip.group.revision ?? 0;
    const res = await fetchWithTimeout(
      groupUrl('/api/group-trips'),
      {
        method: 'PUT',
        headers: groupHeaders(trip),
        body: JSON.stringify(body),
      },
      FETCH_TIMEOUT_MS,
    );
    if (res.status === 409) {
      const conflict = await res.json();
      await applyTripSnapshot(conflict.snapshot);
      const updated = appState.trips.find((t) => t.id === tripId);
      if (updated?.group) {
        updated.group.revision = conflict.revision;
        updated.group.lastSync = conflict.updatedAt || new Date().toISOString();
      }
      await persistAfterServerMerge(appState);
      refreshApp();
      showToast('Someone else saved first — loaded their version.');
      setBannerState('live');
      return;
    }
    if (!res.ok) throw new Error('Could not save to group ledger.');
    const data = await res.json();
    const live = appState.trips.find((t) => t.id === tripId);
    if (live?.group) {
      live.group.revision = data.revision;
      live.group.lastSync = data.updatedAt;
    }
    await persist(appState);
    setBannerState('live');
  } catch {
    setBannerState('error');
    showToast('Could not sync to server. Is the API running?');
  } finally {
    pushing = false;
  }
}

export async function pullSharedTrip(tripId = currentTripId, { quiet = false } = {}) {
  const trip = appState.trips.find((t) => t.id === tripId);
  if (!trip?.group?.roomToken) return false;
  if (!navigator.onLine) {
    if (!quiet) showToast('You need internet to refresh the shared trip.');
    return false;
  }
  const res = await fetchWithTimeout(
    groupUrl('/api/group-trips'),
    { headers: groupHeaders(trip) },
    FETCH_TIMEOUT_MS,
  );
  if (!res.ok) throw new Error('Could not load the shared trip.');
  const data = await res.json();
  if ((trip.group.revision ?? 0) === data.revision && quiet) return false;
  const localRev = trip.group.revision ?? 0;
  const serverAhead = data.revision > localRev;
  await applyTripSnapshot(data.snapshot);
  const live = appState.trips.find((t) => t.id === tripId);
  if (live?.group) {
    live.group.revision = data.revision;
    live.group.lastSync = data.updatedAt;
  }
  await persistAfterServerMerge(appState);
  if (tripId === currentTripId) refreshApp();
  if (tripId === currentTripId) setBannerState('live');
  if (!quiet && serverAhead) showToast('Updated from crew.');
  return true;
}

export function scheduleGroupPush() {
  if (skipGroupPush) return;
  const trip = currentTrip();
  if (!tripIsShared(trip)) return;
  clearTimeout(window.__groupPushTimer);
  window.__groupPushTimer = setTimeout(() => {
    pushSharedTrip().catch(() => {});
  }, PUSH_DELAY_MS);
}

export function onActiveTripChanged() {
  connectLiveSync(currentTrip());
  if (tripIsShared()) pullSharedTrip(currentTripId, { quiet: true }).catch(() => {});
}

export function connectLiveSync(trip) {
  if (!trip?.group?.roomToken || !tripIsShared(trip)) return;
  setBannerState('live');
}

function startPolling() {
  stopPolling();
  pollTimer = setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    for (const t of sharedTrips()) {
      pullSharedTrip(t.id, { quiet: true }).catch(() => {});
    }
  }, POLL_MS);
}

export function stopPolling() {
  clearInterval(pollTimer);
}

export async function bootstrapSharedTrips() {
  for (const t of sharedTrips()) {
    await pullSharedTrip(t.id, { quiet: true }).catch(() => {});
  }
  connectLiveSync(currentTrip());
  startPolling();
}

export function updateGroupBanner(extra = '') {
  const el = $('groupShareBanner');
  if (!el) return;
  const trip = currentTrip();
  if (!tripIsShared(trip)) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  const code = trip.group.joinCode;
  const status =
    bannerState === 'saving'
      ? 'Saving…'
      : bannerState === 'offline'
        ? 'Offline — saved on this phone until back online'
        : bannerState === 'error'
          ? 'Sync problem — check server connection'
          : 'Live · crew sync';
  const when = trip.group.lastSync ? new Date(trip.group.lastSync).toLocaleTimeString() : '';
  el.title = 'Tap to reload from crew';
  el.innerHTML = `<span class="group-pill">Crew trip</span> Code <strong>${code}</strong> · ${status}${when ? ` · ${when}` : ''} ${extra}`;
}

export async function enableGroupShare(tripId) {
  const snap = await buildTripSnapshot(tripId);
  const res = await fetchWithTimeout(
    groupUrl('/api/group-trips'),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(snap),
    },
    FETCH_TIMEOUT_MS,
  );
  if (!res.ok) {
    const hint =
      res.status === 404
        ? 'API not found — hard-refresh the page or redeploy the server.'
        : 'Server could not create a share code. Use start-with-server or deploy Docker first.';
    throw new Error(hint);
  }
  const data = await res.json();
  const trip = appState.trips.find((t) => t.id === tripId);
  trip.group = {
    joinCode: data.joinCode,
    roomToken: data.roomToken,
    revision: data.revision,
    lastSync: data.updatedAt,
  };
  await persist(appState);
  connectLiveSync(trip);
  setBannerState('live');
  return data.joinCode;
}

export async function joinGroupTrip(joinCode) {
  const code = joinCode.trim().toUpperCase().replace(/\s+/g, '');
  if (code.length < 6) throw new Error('Enter the trip code from your friend.');
  let res;
  try {
    res = await fetchWithTimeout(
      groupUrl('/api/group-trips/join'),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ joinCode: code }),
      },
      FETCH_TIMEOUT_MS,
    );
  } catch (e) {
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') {
      throw new Error('Server timed out. Check Tailscale VPN is on, then try Join again.');
    }
    throw new Error('Cannot reach the server. Open the trip URL your host gave you (Tailscale on).');
  }
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(
      'Server returned the web page instead of the API. Hard-refresh the app (or re-open https://…/trip/).',
    );
  }
  const data = await res.json();
  if (res.status === 404) throw new Error('No trip found for that code. Check the code or ask the creator to share again.');
  if (!res.ok) throw new Error(data?.error || 'Could not join trip.');
  await applyTripSnapshot(data.snapshot);
  const joined = appState.trips.find((t) => t.id === data.snapshot.trip.id);
  if (joined) {
    joined.group = {
      joinCode: data.joinCode,
      roomToken: data.roomToken,
      revision: data.revision,
      lastSync: data.updatedAt,
    };
  }
  setCurrentTripId(data.snapshot.trip.id);
  await persistAfterServerMerge(appState);
  connectLiveSync(joined);
  setBannerState('live');
}

export function wireGroupShare() {
  $('enableGroupShareBtn')?.addEventListener('click', async () => {
    const tripId = editingTripIdForShare();
    if (!tripId) return;
    try {
      const code = await enableGroupShare(tripId);
      $('groupShareCode').textContent = code;
      $('groupShareBlock').hidden = false;
      $('enableGroupShareBtn').hidden = true;
      $('groupSyncActions')?.removeAttribute('hidden');
      refreshSharePanel();
      showToast(`Crew code: ${code} — share with everyone.`);
    } catch (err) {
      showToast(err.message || 'Could not share trip.');
    }
  });

  $('copyJoinCodeBtn')?.addEventListener('click', () => {
    const code = $('groupShareCode').textContent;
    navigator.clipboard?.writeText(code).then(() => showToast('Code copied.'));
  });

  $('pullCrewBtn')?.addEventListener('click', async () => {
    const tripId = editingTripIdForShare();
    if (!tripId) return;
    showToast('Loading from crew…');
    try {
      await pullSharedTrip(tripId, { quiet: false });
      refreshApp();
    } catch {
      showToast('Could not load from crew. Check Tailscale and /api/health.');
    }
  });

  $('pushCrewBtn')?.addEventListener('click', async () => {
    const tripId = editingTripIdForShare();
    if (!tripId) return;
    showToast('Saving to crew…');
    try {
      await pushSharedTrip(tripId);
      refreshApp();
      showToast('Saved for the crew.');
    } catch {
      showToast('Could not save to crew.');
    }
  });

  $('groupShareBanner')?.addEventListener('click', () => {
    if (!tripIsShared(currentTrip())) return;
    pullSharedTrip(currentTripId, { quiet: false }).catch(() => {});
  });

  $('joinTripBtn')?.addEventListener('click', () => {
    $('joinCodeInput').value = '';
    showModal('joinTripModal');
    $('joinCodeInput').focus();
  });

  $('joinTripForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submit = e.submitter;
    const input = $('joinCodeInput');
    if (submit) submit.disabled = true;
    showToast('Joining…');
    try {
      await joinGroupTrip(input?.value || '');
      closeModal('joinTripModal');
      refreshApp();
      showToast('You’re on the crew trip — saves sync to everyone.');
    } catch (err) {
      showToast(err.message || 'Could not join.');
    } finally {
      if (submit) submit.disabled = false;
    }
  });

  window.addEventListener('roamledger-persisted', () => scheduleGroupPush());
  window.addEventListener('online', () => {
    for (const t of sharedTrips()) pushSharedTrip(t.id).catch(() => {});
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') return;
    bootstrapSharedTrips().catch(() => {});
    const trip = currentTrip();
    if (tripIsShared(trip)) connectLiveSync(trip);
  });
}

let editingTripIdShare = null;
export function setShareEditingTripId(id) {
  editingTripIdShare = id;
  refreshSharePanel();
}

function editingTripIdForShare() {
  return editingTripIdShare || currentTripId;
}

export function refreshSharePanel() {
  const block = $('groupShareBlock');
  const enableBtn = $('enableGroupShareBtn');
  const section = $('tripGroupShareSection');
  if (!block || !enableBtn) return;
  const tripId = editingTripIdForShare();
  if (!tripId) {
    section?.setAttribute('hidden', '');
    return;
  }
  section?.removeAttribute('hidden');
  const trip = appState.trips.find((t) => t.id === tripId);
  if (!trip) return;
  const syncActions = $('groupSyncActions');
  if (tripIsShared(trip)) {
    block.hidden = false;
    enableBtn.hidden = true;
    $('groupShareCode').textContent = trip.group.joinCode;
    syncActions?.removeAttribute('hidden');
  } else {
    block.hidden = true;
    enableBtn.hidden = false;
    $('groupShareCode').textContent = '';
    syncActions?.setAttribute('hidden', '');
  }
}