import { useTimeoutFn } from "@vueuse/core";
import { computed, ref } from "vue";
import { copyText } from "@/lib/copyText";

// 仅保存本组件刚写出的文本；不监听、不读取系统剪贴板。
export function useDesktopClipboard() {
  const copied = ref(false);
  const text = ref("");
  const isSupported = computed(
    () => typeof document.execCommand === "function" || !!navigator.clipboard?.writeText,
  );
  const { start, stop } = useTimeoutFn(
    () => {
      copied.value = false;
    },
    1500,
    { immediate: false },
  );
  let sequence = 0;
  async function copy(value: string) {
    const id = ++sequence;
    stop();
    copied.value = false;
    const ok = await copyText(value, () => id === sequence);
    if (ok && id === sequence) {
      text.value = value;
      copied.value = true;
      start();
    }
    return ok;
  }
  return { copied, text, isSupported, copy };
}
