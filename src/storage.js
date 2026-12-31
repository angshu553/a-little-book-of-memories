const DB_NAME = "little-book-of-memories";
const DB_VERSION = 2;
const STORE_NAME = "memories";
const KEEPSAKE_STORE = "keepsakes";

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
      if (!database.objectStoreNames.contains(KEEPSAKE_STORE)) {
        database.createObjectStore(KEEPSAKE_STORE, { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transact(mode, operation) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode);
    const store = transaction.objectStore(STORE_NAME);
    let result;
    try {
      result = operation(store);
    } catch (error) {
      reject(error);
      database.close();
      return;
    }
    transaction.oncomplete = () => {
      database.close();
      resolve(result);
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error);
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error || new Error("The scrapbook could not be saved."));
    };
  });
}

export async function getMemories() {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
    request.onsuccess = () => {
      database.close();
      resolve(request.result);
    };
    request.onerror = () => {
      database.close();
      reject(request.error);
    };
  });
}

export function saveMemory(memory) {
  return openDatabase().then((database) => new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    let failure;

    store.get(memory.id).onsuccess = (event) => {
      if (event.target.result) {
        store.put(memory);
        return;
      }

      store.count().onsuccess = (countEvent) => {
        if (countEvent.target.result >= 12) {
          failure = new Error("This book has room for exactly 12 photographs.");
          transaction.abort();
          return;
        }
        store.put(memory);
      };
    };

    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(failure || transaction.error);
    };
    transaction.onabort = () => {
      database.close();
      reject(failure || transaction.error || new Error("The scrapbook could not be saved."));
    };
  }));
}

export function deleteMemory(id) {
  return transact("readwrite", (store) => store.delete(id));
}

export async function getKeepsakes() {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction(KEEPSAKE_STORE, "readonly").objectStore(KEEPSAKE_STORE).getAll();
    request.onsuccess = () => {
      database.close();
      resolve(request.result);
    };
    request.onerror = () => {
      database.close();
      reject(request.error);
    };
  });
}

export async function saveKeepsake(keepsake) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(KEEPSAKE_STORE, "readwrite");
    transaction.objectStore(KEEPSAKE_STORE).put(keepsake);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error);
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error || new Error("The keepsake could not be saved."));
    };
  });
}

export async function deleteKeepsake(key) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(KEEPSAKE_STORE, "readwrite");
    transaction.objectStore(KEEPSAKE_STORE).delete(key);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error);
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error || new Error("The keepsake could not be removed."));
    };
  });
}
