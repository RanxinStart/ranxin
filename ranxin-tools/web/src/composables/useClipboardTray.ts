/**
 * 剪切板图片暂存盘 —— 全局单例
 *
 * 设计目标：
 * 1. 跨组件共享：浮窗（UtilityDock）负责入库展示，上传弹窗（ResultFormModal 等）负责出库拖拽
 * 2. 纯内存：遵循项目「不再使用 localStorage」约束，刷新即清空
 * 3. 入库方式：全局 paste 监听 + 主动 readClipboard 按钮
 * 4. 出库方式：仅拖拽（dragstart 写入自定义 MIME + item id，目标 drop 时回查）
 */
import { ref } from "vue";

export interface ClipboardImageItem {
  id: string;
  file: File;
  url: string;
  addedAt: number;
  /** 拖拽出库后标记，便于视觉提示「已使用」，但保留在盘内可重复使用 */
  used: boolean;
}

// ===== 模块级单例状态（多次调用 useClipboardTray 共享同一份） =====
const items = ref<ClipboardImageItem[]>([]);
let seq = 0;

function genId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  seq += 1;
  return `clip-${Date.now()}-${seq}`;
}

/** 把图片文件加入暂存盘，返回新条目 */
function addItem(file: File): ClipboardImageItem {
  const item: ClipboardImageItem = {
    id: genId(),
    file,
    url: URL.createObjectURL(file),
    addedAt: Date.now(),
    used: false,
  };
  items.value.push(item);
  return item;
}

/** 按 id 移除并释放 objectURL */
function removeItem(id: string) {
  const idx = items.value.findIndex((i) => i.id === id);
  if (idx === -1) return;
  const [removed] = items.value.splice(idx, 1);
  if (removed?.url) URL.revokeObjectURL(removed.url);
}

/** 按 id 取回条目（拖拽目标 drop 时使用） */
function getItem(id: string): ClipboardImageItem | undefined {
  const item = items.value.find((i) => i.id === id);
  if (item) item.used = true;
  return item;
}

function clear() {
  for (const i of items.value) {
    if (i.url) URL.revokeObjectURL(i.url);
  }
  items.value = [];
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
    for (const f of imgs) addItem(f);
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
  return {
    items,
    addItem,
    removeItem,
    getItem,
    clear,
    startPasteListener,
    stopPasteListener,
    readClipboardImages,
  };
}
