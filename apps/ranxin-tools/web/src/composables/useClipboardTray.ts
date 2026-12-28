/**
 * 浏览器本地图片暂存盘：IndexedDB 保存原始 File 与元数据，
 * 模块级单例共享当前页面的拖拽状态，objectURL 仅用于当前页面预览。
 * 与参考图库及服务器完全独立。
 */
import { ref } from "vue";
import {
  type ClipboardTrayRecord,
  clearClipboardRecords,
  deleteClipboardRecord,
  listClipboardRecords,
  saveClipboardRecord,
  useClipboardRecord,
} from "./clipboardTrayStorage";

export interface ClipboardImageItem extends ClipboardTrayRecord {
  url: string;
}

const items = ref<ClipboardImageItem[]>([]);
const loading = ref(false);
const storageError = ref("");
let initialized = false;
let pending = Promise.resolve();
let channel: BroadcastChannel | undefined;
let requestedPersistence = false;
let seq = 0;

function genId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  seq += 1;
  return `clip-${Date.now()}-${seq}-${Math.random().toString(36).slice(2)}`;
}

/** 串行化当前页面的操作，避免初始恢复、删除与粘贴互相覆盖。 */
function enqueue<T>(operation: () => Promise<T>): Promise<T> {
  const task = pending.then(async () => {
    try {
      const result = await operation();
      storageError.value = "";
      return result;
    } catch (error) {
      storageError.value = "剪切板本地存储失败，请检查浏览器存储空间或权限。";
      throw error;
    }
  });
  pending = task.then(
    () => {},
    () => {},
  );
  return task;
}

async function reloadRecords() {
  const records = await listClipboardRecords();
  const previous = new Map(items.value.map((item) => [item.id, item]));
  const next = records
    .sort((a, b) => a.addedAt - b.addedAt || a.id.localeCompare(b.id))
    .map((record) => {
      const existing = previous.get(record.id);
      previous.delete(record.id);
      return { ...record, url: existing?.url ?? URL.createObjectURL(record.file) };
    });
  for (const item of previous.values()) URL.revokeObjectURL(item.url);
  items.value = next;
}

function refresh() {
  loading.value = true;
  return enqueue(reloadRecords).finally(() => {
    loading.value = false;
  });
}

function initialize() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  if (typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel("ranxin-tools-clipboard");
    channel.onmessage = () => {
      void refresh().catch(() => {});
    };
  }
  void refresh().catch(() => {});
}

/** 浏览器允许时申请持久存储；拒绝不会影响正常 IndexedDB 使用。 */
function requestPersistence() {
  if (requestedPersistence || typeof navigator === "undefined" || !navigator.storage?.persist)
    return;
  requestedPersistence = true;
  void navigator.storage.persist().catch(() => {});
}

async function addItem(file: File): Promise<ClipboardImageItem> {
  const record = { id: genId(), file, addedAt: Date.now(), used: false };
  requestPersistence();
  return enqueue(async () => {
    await saveClipboardRecord(record);
    channel?.postMessage("changed");
    await reloadRecords();
    const item = items.value.find((entry) => entry.id === record.id);
    if (!item) throw new Error("剪切板图片已被移除");
    return item;
  });
}

function removeItem(id: string) {
  return enqueue(async () => {
    await deleteClipboardRecord(id);
    channel?.postMessage("changed");
    await reloadRecords();
  });
}

function getItem(id: string): Promise<ClipboardTrayRecord | undefined> {
  return enqueue(async () => {
    const record = await useClipboardRecord(id);
    if (record) {
      channel?.postMessage("changed");
      await reloadRecords();
    }
    return record;
  });
}

function clear() {
  return enqueue(async () => {
    await clearClipboardRecords();
    channel?.postMessage("changed");
    await reloadRecords();
  });
}

// ===== 剪切板读取 =====

/** 从 ClipboardEvent 中提取图片文件（全局 paste 监听用） */
function extractImagesFromClipboardEvent(e: ClipboardEvent): File[] {
  const dt = e.clipboardData;
  if (!dt) return [];
  const files: File[] = [];
  for (let i = 0; i < dt.items.length; i++) {
    const it = dt.items[i];
    if (it.kind === "file" && it.type.startsWith("image/")) {
      const f = it.getAsFile();
      if (f) files.push(f);
    }
  }
  return files;
}

/** 主动调用 Clipboard API 读取剪切板图片（按钮触发） */
async function readClipboardImages(): Promise<File[]> {
  if (!navigator.clipboard || typeof navigator.clipboard.read !== "function") {
    throw new Error("当前浏览器不支持 Clipboard API 读取");
  }
  const clipboardItems = await navigator.clipboard.read();
  const files: File[] = [];
  for (const ci of clipboardItems) {
    const imageType = ci.types.find((t) => t.startsWith("image/"));
    if (!imageType) continue;
    const blob = await ci.getType(imageType);
    const ext = imageType.split("/")[1] || "png";
    files.push(new File([blob], `clipboard-${Date.now()}.${ext}`, { type: imageType }));
  }
  return files;
}

// ===== 全局 paste 监听（在 UtilityDock setup 中调用一次） =====
let pasteHandler: ((e: ClipboardEvent) => void) | null = null;

function startPasteListener() {
  if (pasteHandler) return;
  pasteHandler = (e: ClipboardEvent) => {
    const imgs = extractImagesFromClipboardEvent(e);
    if (imgs.length === 0) return; // 非图片粘贴放行，不影响文本输入
    e.preventDefault();
    for (const f of imgs) void addItem(f).catch(() => {});
  };
  window.addEventListener("paste", pasteHandler);
}

function stopPasteListener() {
  if (!pasteHandler) return;
  window.removeEventListener("paste", pasteHandler);
  pasteHandler = null;
}

/** 拖拽出库时写入 dataTransfer 的自定义 MIME */
export const TRAY_DRAG_MIME = "application/x-ranxin-clipboard-tray";

export function useClipboardTray() {
  initialize();
  return {
    items,
    loading,
    storageError,
    refresh,
    addItem,
    removeItem,
    getItem,
    clear,
    startPasteListener,
    stopPasteListener,
    readClipboardImages,
  };
}
