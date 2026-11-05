import { ref } from "vue";

export interface ToastItem {
  id: number;
  message: string;
  type: "success" | "error" | "info";
}

const toasts = ref<ToastItem[]>([]);
let counter = 0;

function push(message: string, type: ToastItem["type"], duration = 2000) {
  const id = ++counter;
  toasts.value.push({ id, message, type });
  setTimeout(() => {
    remove(id);
  }, duration);
}

function remove(id: number) {
  const idx = toasts.value.findIndex((t) => t.id === id);
  if (idx >= 0) toasts.value.splice(idx, 1);
}

/**
 * 轻量级 Toast（非阻塞，自动消失）
 * 全局单例，多组件共享同一个 toasts 数组
 */
export function useToast() {
  return {
    toasts,
    remove,
    success: (msg: string, duration?: number) => push(msg, "success", duration),
    error: (msg: string, duration?: number) => push(msg, "error", duration),
    info: (msg: string, duration?: number) => push(msg, "info", duration),
  };
}
