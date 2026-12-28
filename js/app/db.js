import { DB_NAME, DB_VERSION } from './constants.js';

/** @type {IDBDatabase | undefined} */
let db;

export function getDb() {
  return db;
}

export function openDatabase() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const database = req.result;
      if (!database.objectStoreNames.contains('state')) {
        database.createObjectStore('state', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      db = req.result;
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
}

export function readState() {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('state', 'readonly');
    const req = tx.objectStore('state').get('main');
    req.onsuccess = () => resolve(req.result?.data || { trips: [], expenses: [] });
    req.onerror = () => reject(req.error);
  });
}

export function persist(data) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('state', 'readwrite');
    tx.objectStore('state').put({ id: 'main', data });
    tx.oncomplete = () => {
      window.dispatchEvent(new CustomEvent('roamledger-persisted'));
      resolve();
    };
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}