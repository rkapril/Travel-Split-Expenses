import { STORAGE_ACTIVE_TRIP, ROAMLEDGER_BUILD } from './constants.js';
import { openDatabase, readState, persist } from './db.js';
import { $, wireModalChrome } from './dom.js';
import { esc } from './format.js';
import { fillCurrency } from './currency.js';
import { appState, setCurrentTripId } from './state.js';
import { render } from './render.js';
import { setAppRefresh } from './refresh.js';
import { wireTripControls } from './trips.js';
import { wireExpenseControls } from './expenses.js';
import { wireOcr } from './ocr.js';
import { updateSplitCheck } from './expenses.js';
import { wireGroupShare, updateGroupBanner, bootstrapSharedTrips } from './group-sync.js';
import { wireBatchExpenses } from './batch-expenses.js';

async function init() {
  try {
    await openDatabase();
    const data = await readState();
    appState.trips = Array.isArray(data.trips) ? data.trips : [];
    appState.expenses = Array.isArray(data.expenses) ? data.expenses : [];
    setCurrentTripId(localStorage.getItem(STORAGE_ACTIVE_TRIP));
    fillCurrency($('tripCurrencyInput'), 'USD');

    setAppRefresh(render);
    wireModalChrome();
    wireTripControls(render);
    wireExpenseControls();
    wireBatchExpenses();
    wireOcr(updateSplitCheck);
    wireGroupShare();

    await bootstrapSharedTrips();
    render();
    updateGroupBanner();

    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (refreshing) return;
        refreshing = true;
        location.reload();
      });
      const swUrl = new URL('../../sw.js', import.meta.url);
      swUrl.searchParams.set('v', String(ROAMLEDGER_BUILD));
      const scope = new URL('../../', import.meta.url);
      navigator.serviceWorker
        .register(swUrl, { scope: scope.pathname, updateViaCache: 'none' })
        .then((reg) => {
          const skip = () => reg.waiting?.postMessage({ type: 'SKIP_WAITING' });
          skip();
          reg.addEventListener('updatefound', () => {
            const worker = reg.installing;
            worker?.addEventListener('statechange', () => {
              if (worker.state === 'installed' && navigator.serviceWorker.controller) skip();
            });
          });
          return reg.update();
        })
        .catch(() => {});
    }
  } catch (err) {
    document.body.innerHTML =
      '<main style="max-width:660px;margin:10vh auto;padding:28px;font:16px/1.5 system-ui">' +
      '<h1>RoamLedger could not open its local database</h1>' +
      '<p>This browser may have storage disabled. Open the app in a regular browser window and allow site storage, then try again.</p>' +
      `<p>${esc(err.message)}</p></main>`;
  }
}

init();