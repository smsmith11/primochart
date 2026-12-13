const DATABASE = "primochart";
const STORE = "data";
const STATE_KEY = "state";
let databasePromise;

// Keep the original database and store for users migrating their local log.
export function database() {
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

export async function updateState(mutate) {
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

export function saveState(state) {
  return updateState(() => state);
}
