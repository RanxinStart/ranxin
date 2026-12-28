import { useDropZone, useEventListener, useFileDialog } from "@vueuse/core";
import { computed, onScopeDispose, type Ref, ref } from "vue";
import { sessionVersion } from "@/auth/useAuth";
import { useClipboardTray } from "@/composables/useClipboardTray";
import { extractImagesFromDrop } from "@/composables/useImageDrop";
import { useToast } from "@/composables/useToast";

type Save = (
  blob: Blob,
  width: number,
  height: number,
  session: number,
) => Promise<{ filename: string }>;
type Output = "download" | "tray" | "save";

export function encodeCanvasPng(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("PNG 编码失败"))),
      "image/png",
    ),
  );
}

export function useGilbertFiles(options: {
  root: Ref<HTMLElement | null>;
  busy: Readonly<Ref<boolean>>;
  load: (data: ImageData, name: string) => void;
  save: Save;
}) {
  const toast = useToast();
  const tray = useClipboardTray();
  const reading = ref(false);
  const writing = ref<Output | null>(null);
  const locked = computed(() => options.busy.value || reading.value || !!writing.value);
  let disposed = false;
  onScopeDispose(() => {
    disposed = true;
  });
  const fileDialog = useFileDialog({
    multiple: false,
    accept: "image/*",
    reset: true,
  });
  async function loadFrom(getFile: () => Promise<File | undefined>) {
    if (locked.value) return;
    reading.value = true;
    let bitmap: ImageBitmap | undefined;
    try {
      const file = await getFile();
      if (!file) throw new Error("未找到可用图片");
      bitmap = await createImageBitmap(file);
      if (disposed) return;
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("无法创建画布");
      ctx.drawImage(bitmap, 0, 0);
      options.load(ctx.getImageData(0, 0, bitmap.width, bitmap.height), file.name);
    } catch (error) {
      if (!disposed)
        toast.error(
          error instanceof DOMException && error.name === "NotAllowedError"
            ? "无法读取剪贴板，请按 Ctrl + V 粘贴图片"
            : error instanceof Error
              ? error.message
              : "无法读取图片",
        );
    } finally {
      bitmap?.close();
      reading.value = false;
    }
  }
  function openFile(file: File) {
    return loadFrom(async () => file);
  }
  fileDialog.onChange((files) => {
    if (files?.[0]) void openFile(files[0]);
  });
  const { isOverDropZone } = useDropZone(options.root, {
    onDrop(_files, event) {
      void loadFrom(async () => (await extractImagesFromDrop(event))[0]);
    },
  });
  useEventListener("paste", (event: ClipboardEvent) => {
    const root = options.root.value;
    if (!root?.getClientRects().length || locked.value) return;
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (target?.closest("input,textarea,[contenteditable=true]")) return;
    if (root.closest("[data-app-window]") && !root.contains(target)) return;
    const file = Array.from(event.clipboardData?.files ?? []).find((item) =>
      item.type.startsWith("image/"),
    );
    if (!file) return;
    event.preventDefault();
    void openFile(file);
  });
  async function output(
    action: Output,
    canvas: HTMLCanvasElement | null | undefined,
    filename: string,
  ) {
    if (locked.value || !canvas?.width || !canvas.height) return;
    const session = sessionVersion.value;
    writing.value = action;
    try {
      const blob = await encodeCanvasPng(canvas);
      if (disposed) return;
      const name = `${filename.replace(/\.[^./]+$/, "") || "gilbert"}-gilbert.png`;
      if (action === "save") {
        const record = await options.save(blob, canvas.width, canvas.height, session);
        toast.success(`已保存 ${record.filename}`);
      } else if (action === "tray") {
        await tray.addItem(new File([blob], name, { type: "image/png" }));
        toast.success("已放入剪贴板暂存盘");
      } else {
        const a = document.createElement("a");
        const url = URL.createObjectURL(blob);
        a.href = url;
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (error) {
      if (!disposed) toast.error(error instanceof Error ? error.message : "图片导出失败");
    } finally {
      writing.value = null;
    }
  }
  return {
    reading,
    writing,
    locked,
    openFile,
    output,
    isOverDropZone,
    choose: () => {
      if (!locked.value) fileDialog.open();
    },
    paste: () => loadFrom(async () => (await tray.readClipboardImages())[0]),
  };
}
