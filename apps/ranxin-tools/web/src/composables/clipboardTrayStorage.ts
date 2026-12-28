export interface ClipboardTrayRecord {
  id: string;
  file: File;
  addedAt: number;
  used: boolean;
}

const DATABASE = "ranxin-tools-clipboard";
const STORE = "images";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("当前浏览器不支持 IndexedDB"));
      return;
    }
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** 等待整个事务提交，不能把单次 request 成功误认为已持久化。 */
async function transact<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore, result: (value: T) => void) => void,
): Promise<T> {
  const db = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      let value: T;
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(tx.error ?? new Error("剪切板存储事务已中止"));
      try {
        operation(tx.objectStore(STORE), (next) => {
          value = next;
        });
      } catch (error) {
        tx.abort();
        reject(error);
      }
    });
  } finally {
    db.close();
  }
}

export function listClipboardRecords(): Promise<ClipboardTrayRecord[]> {
  return transact("readonly", (store, result) => {
    const request = store.getAll();
    request.onsuccess = () => result(request.result as ClipboardTrayRecord[]);
  });
}

export function saveClipboardRecord(record: ClipboardTrayRecord): Promise<void> {
  return transact("readwrite", (store, result) => {
    store.add(record);
    result(undefined);
  });
}

export function deleteClipboardRecord(id: string): Promise<void> {
  return transact("readwrite", (store, result) => {
    store.delete(id);
    result(undefined);
  });
}

export function clearClipboardRecords(): Promise<void> {
  return transact("readwrite", (store, result) => {
    store.clear();
    result(undefined);
  });
}

/** 在同一事务内读取、标记，防止其他标签页删除后又被写回。 */
export function useClipboardRecord(id: string): Promise<ClipboardTrayRecord | undefined> {
  return transact("readwrite", (store, result) => {
    const request = store.get(id);
    request.onsuccess = () => {
      const record = request.result as ClipboardTrayRecord | undefined;
      if (record && !record.used) {
        record.used = true;
        store.put(record);
      }
      result(record);
    };
  });
}
