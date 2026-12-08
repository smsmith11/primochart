const DATABASE = "primochart";
const STORE = "data";
const STATE_KEY = "state";
const RECOVERY_PREFIX = "recovery:";
const RECOVERY_LIMIT = 30;
let databasePromise;

function database() {
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => {
        const db = request.result;
        db.onclose = () => { databasePromise = undefined; };
        db.onversionchange = () => {
          db.close();
          databasePromise = undefined;
        };
        resolve(db);
      };
      request.onblocked = () => reject(new Error("Close another PrimoChart window and reload to open the workout log."));
      request.onerror = () => reject(request.error);
    }).catch(error => {
      databasePromise = undefined;
      throw error;
    });
  }
  return databasePromise;
}

function writeTransaction(db) {
  try {
    return db.transaction(STORE, "readwrite", { durability: "strict" });
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    return db.transaction(STORE, "readwrite");
  }
}

export async function loadState() {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE);
    const request = transaction.objectStore(STORE).get(STATE_KEY);
    transaction.oncomplete = () => resolve(request.result ?? null);
    transaction.onabort = () => reject(transaction.error ?? new Error("Could not read saved data."));
  });
}

function writeRecovery(store, data, reason) {
  const savedAt = new Date().toISOString();
  const key = RECOVERY_PREFIX + savedAt + ":" + crypto.randomUUID();
  store.put({ savedAt, reason, data }, key);
  const range = IDBKeyRange.bound(RECOVERY_PREFIX, RECOVERY_PREFIX + "\uffff");
  const cursor = store.openKeyCursor(range, "prev");
  let kept = 0;
  cursor.onsuccess = () => {
    const entry = cursor.result;
    if (!entry) return;
    if (++kept > RECOVERY_LIMIT) store.delete(entry.primaryKey);
    entry.continue();
  };
}

export async function updateState(mutate, { recover = false } = {}) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = writeTransaction(db);
    const store = transaction.objectStore(STORE);
    const request = store.get(STATE_KEY);
    let nextState;

    request.onsuccess = () => {
      try {
        const previous = request.result ?? null;
        nextState = mutate(previous);
        if (recover && previous) writeRecovery(store, previous, "Before restore or replacement");
        store.put(nextState, STATE_KEY);
      } catch (error) {
        reject(error);
        transaction.abort();
      }
    };
    transaction.oncomplete = () => resolve(nextState);
    transaction.onabort = () => reject(transaction.error ?? new Error("Could not save your changes."));
  });
}

export async function saveRecovery(data) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = writeTransaction(db);
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error("Could not save a local recovery copy."));
    writeRecovery(transaction.objectStore(STORE), data, "Completed workout");
  });
}

export async function listRecoveries() {
  const db = await database();
  return new Promise((resolve, reject) => {
    const results = [];
    const transaction = db.transaction(STORE);
    const range = IDBKeyRange.bound(RECOVERY_PREFIX, RECOVERY_PREFIX + "\uffff");
    const request = transaction.objectStore(STORE).openCursor(range, "prev");
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      const { savedAt, reason, data } = cursor.value;
      results.push({ id:cursor.key, savedAt, reason, workouts:data.workouts.length, cardio:data.cardio.length, routines:data.routines.length });
      cursor.continue();
    };
    transaction.oncomplete = () => resolve(results);
    transaction.onabort = () => reject(transaction.error ?? new Error("Could not read recovery copies."));
  });
}

export async function loadRecovery(id) {
  if (!String(id).startsWith(RECOVERY_PREFIX)) return null;
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE);
    const request = transaction.objectStore(STORE).get(id);
    transaction.oncomplete = () => resolve(request.result?.data ?? null);
    transaction.onabort = () => reject(transaction.error ?? new Error("Could not read the recovery copy."));
  });
}

export function saveState(state) {
  return updateState(() => state);
}

export async function requestStoragePersistence() {
  try {
    return await navigator.storage?.persist?.() ?? false;
  } catch {
    return false;
  }
}

export async function registerOffline() {
  const serviceWorker = navigator.serviceWorker;
  if (!serviceWorker) return false;

  const script = new URL("./service-worker.js", import.meta.url);
  let cleanup = () => {};
  try {
    return await new Promise(resolve => {
      let controller;
      let port;
      function verifyController() {
        const next = serviceWorker.controller;
        if (next === controller) return;
        port?.close();
        port = null;
        controller = next;
        if (controller?.scriptURL !== script.href) return;
        const channel = new MessageChannel();
        port = channel.port1;
        port.onmessage = event => {
          if (serviceWorker.controller === next) resolve(event.data === true);
        };
        try {
          controller.postMessage("offline-status", [channel.port2]);
        } catch {
          resolve(false);
        }
      }

      const timeout = setTimeout(() => resolve(false), 10000);
      serviceWorker.addEventListener("controllerchange", verifyController);
      cleanup = () => {
        clearTimeout(timeout);
        serviceWorker.removeEventListener("controllerchange", verifyController);
        port?.close();
      };

      verifyController();
      serviceWorker.register(script).then(verifyController).catch(() => {
        if (!port) resolve(false);
      });
    });
  } finally {
    cleanup();
  }
}
