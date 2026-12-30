import type { GalleryPost } from "@shared/yande";

export interface Favorite extends GalleryPost {
  savedAt: number;
}
export interface SaveDirectory extends FileSystemDirectoryHandle {
  queryPermission(options: { mode: "readwrite" }): Promise<PermissionState>;
}

function openStore() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("ranxin-yande", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("favorites", { keyPath: "id" });
      request.result.createObjectStore("handles");
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

// 只在事务提交后更新界面，避免磁盘空间不足时显示已收藏。
async function transact<T>(
  name: "favorites" | "handles",
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
) {
  const db = await openStore();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(name, mode);
      const request = run(tx.objectStore(name));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const readFavorites = () =>
  transact<Favorite[]>("favorites", "readonly", (s) => s.getAll()).then((items) =>
    items.sort((a, b) => b.savedAt - a.savedAt),
  );
export const rememberFavorite = (post: Favorite) =>
  transact("favorites", "readwrite", (s) => s.put({ ...post }));
export const forgetFavorite = (id: number) =>
  transact("favorites", "readwrite", (s) => s.delete(id));
export const readDirectory = () =>
  transact<SaveDirectory | undefined>("handles", "readonly", (s) => s.get("directory"));
export const forgetDirectory = () => transact("handles", "readwrite", (s) => s.delete("directory"));
export const rememberDirectory = (dir: SaveDirectory) =>
  transact("handles", "readwrite", (s) => s.put(dir, "directory"));

export function filterFavorites(items: Favorite[], search: string) {
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return items;
  return items.filter((item) => {
    const searchable = [String(item.id), `#${item.id}`, ...item.tags.toLowerCase().split(/\s+/)];
    const rating = { s: "safe", q: "questionable", e: "explicit" }[item.rating] ?? item.rating;
    return words.every((word) =>
      word.startsWith("rating:")
        ? [rating, item.rating].includes(word.slice(7))
        : searchable.some((key) => key.includes(word)),
    );
  });
}
