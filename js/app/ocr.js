import { VENDOR_TESSERACT_BASE } from './constants.js';
import { $ } from './dom.js';
import { money } from './format.js';
import { receiptBlob } from './state.js';
import { parseReceiptItems, parseTotalFromReceipt } from './receipt-parse.js';
import { setReceiptItems } from './receipt-items-ui.js';

let ocrPromise;

async function vendorScriptExists() {
  try {
    const res = await fetch(`${VENDOR_TESSERACT_BASE}/tesseract.min.js`, { method: 'HEAD' });
    return res.ok;
  } catch {
    return false;
  }
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const sc = document.createElement('script');
    sc.src = src;
    sc.onload = () => resolve();
    sc.onerror = () => reject(new Error(`Could not load OCR script from ${src}`));
    document.head.append(sc);
  });
}

async function loadOCR() {
  if (window.Tesseract) return window.Tesseract;
  if (ocrPromise) return ocrPromise.then(() => window.Tesseract);
  ocrPromise = (async () => {
    const hasLocal = await vendorScriptExists();
    if (hasLocal) {
      await loadScript(`${VENDOR_TESSERACT_BASE}/tesseract.min.js`);
    } else {
      await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js');
    }
    if (!window.Tesseract) throw new Error('OCR engine failed to initialize.');
  })();
  await ocrPromise;
  return window.Tesseract;
}

function tesseractOptions() {
  const base = VENDOR_TESSERACT_BASE;
  return {
    workerPath: `${base}/worker.min.js`,
    corePath: `${base}/tesseract-core.wasm.js`,
    langPath: `${base}/`,
    logger: (m) => {
      if (m.status === 'recognizing text') {
        $('ocrStatus').textContent = `Reading receipt… ${Math.round((m.progress || 0) * 100)}%`;
      }
    },
  };
}

/** @param {() => void} onSplitCheck */
export function wireOcr(onSplitCheck) {
  $('ocrBtn').onclick = async () => {
    if (!receiptBlob) return;
    $('ocrBtn').disabled = true;
    $('ocrStatus').textContent = 'Loading OCR engine… (receipt stays on this device)';
    let worker;
    try {
      const Tesseract = await loadOCR();
      const opts = (await vendorScriptExists()) ? tesseractOptions() : {
        logger: (m) => {
          if (m.status === 'recognizing text') {
            $('ocrStatus').textContent = `Reading receipt… ${Math.round((m.progress || 0) * 100)}%`;
          }
        },
      };
      worker = await Tesseract.createWorker('eng', 1, opts);
      const result = await worker.recognize(receiptBlob);
      const text = result.data.text || '';
      const lines = text
        .split(/\r?\n/)
        .map((x) => x.trim())
        .filter(Boolean);
      const items = parseReceiptItems(text);
      setReceiptItems(items);
      const amount = parseTotalFromReceipt(text);
      if (amount !== null) {
        $('expenseAmount').value = amount.toFixed(2);
        onSplitCheck();
      }
      const nItems = items.filter((i) => i.kind === 'item').length;
      if (items.length) {
        $('ocrStatus').textContent =
          `Found ${nItems} item line(s)` +
          (items.some((i) => i.kind === 'tax' || i.kind === 'service') ? ', tax/service lines too.' : '.') +
          ' Assign people below, then Apply to split. Totals are best-effort — check the photo.';
      } else if (amount !== null) {
        $('ocrStatus').textContent = `Read total ${money(amount, $('expenseCurrency').value)}. No line items detected — enter split manually.`;
      } else {
        $('ocrStatus').textContent =
          'Could not read lines clearly. Try a flatter photo, or enter amounts manually.';
      }
      if (lines[0] && !$('expenseName').value) {
        $('expenseName').value = lines[0].slice(0, 120);
      }
    } catch (err) {
      $('ocrStatus').textContent =
        err.message || 'Receipt reading failed. Run scripts/fetch-vendor.ps1 on the server or enter details manually.';
    } finally {
      if (worker) await worker.terminate();
      $('ocrBtn').disabled = !receiptBlob;
    }
  };
}