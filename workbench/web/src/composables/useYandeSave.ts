import { useStorage, useTimeoutFn } from "@vueuse/core";
import { ref, shallowRef } from "vue";
import { client, errorMessage } from "@/api";
import {
  defaultSaveOptions,
  imageName,
  prepareImage,
  type SaveOptions,
  type SaveTarget,
  writeImage,
} from "@/lib/yandeSave";
import { readDirectory, rememberDirectory, type SaveDirectory } from "@/lib/yandeStorage";

type DirectoryPicker = (opts: { mode: "readwrite" }) => Promise<SaveDirectory>;
const picker = (window as Window & { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker;
const mode = { mode: "readwrite" } as const;
type SaveLog = { time: string; text: string; failed: boolean };

async function readImage(url: string) {
  try {
    const response = await client.post<Blob>(
      "/yande/image",
      { url },
      {
        headers: { "x-ranxin-action": "yande" },
        responseType: "blob",
        timeout: 70000,
      },
    );
    return response.data;
  } catch (error) {
    const response = (error as { response?: { data?: unknown; status?: number } }).response;
    if (response?.status === 404) throw Error("请保存当前工作并重开工作台，启用图片保存接口");
    const data = response?.data;
    if (data instanceof Blob && data.type.includes("application/json")) {
      const reason = JSON.parse(await data.text());
      throw Error(reason.error || "下载失败");
    }
    throw error;
  }
}

// 同一窗口中连续保存同名文件也按点击顺序写入。
let writes = Promise.resolve();
export function useYandeSave() {
  const options = useStorage<SaveOptions>(
    "ranxin:yande:save:v1",
    { ...defaultSaveOptions },
    undefined,
    { mergeDefaults: true },
  );
  const logs = useStorage<SaveLog[]>("ranxin:yande:log:v1", []);
  const directory = shallowRef<SaveDirectory>();
  const settings = ref(false);
  const pending = ref(0);
  const feedback = ref("");
  const problem = ref(false);
  const { start, stop } = useTimeoutFn(
    () => {
      feedback.value = "";
    },
    4300,
    { immediate: false },
  );
  function notify(message: string, failed = false) {
    feedback.value = message;
    problem.value = failed;
    start();
  }
  function record(message: string, failed = false) {
    logs.value = [
      { time: new Date().toLocaleString(), text: message, failed },
      ...logs.value,
    ].slice(0, 50);
    notify(message, failed);
  }
  const restored = readDirectory()
    .then((dir) => {
      if (!directory.value) directory.value = dir;
    })
    .catch(() => notify("无法读取保存目录，请重新选择", true));
  async function chooseDirectory() {
    if (!picker) throw Error("当前窗口不支持选择文件夹");
    const dir = await picker.call(window, mode);
    directory.value = dir;
    await rememberDirectory(dir);
    return dir;
  }
  function reportError(e: unknown) {
    if (e instanceof DOMException && e.name === "AbortError") {
      notify("已取消保存");
      return;
    }
    const message =
      e instanceof DOMException && e.name === "NotAllowedError"
        ? "请在快捷保存设置里重新授权文件夹"
        : errorMessage(e);
    record(`保存失败 · ${message}`, true);
  }
  async function pick() {
    try {
      const dir = await chooseDirectory();
      notify(`已选择文件夹 · ${dir.name}`);
    } catch (e) {
      reportError(e);
    }
  }
  async function save(target: SaveTarget) {
    if (!target.url || !/^https:\/\/(assets|files)\.yande\.re\//.test(target.url)) {
      notify("当前图片不可保存", true);
      return;
    }
    const config = { ...options.value };
    try {
      const name = imageName(target, config);
      let dir = directory.value;
      if (picker) {
        await restored;
        dir = directory.value ?? (await chooseDirectory());
        if (
          (await dir.queryPermission(mode)) !== "granted" &&
          (await dir.requestPermission(mode)) !== "granted"
        )
          throw Error("请重新授权保存目录");
      }
      const destination = dir;
      pending.value++;
      stop();
      feedback.value = "";
      const perform = async () => {
        try {
          const source = await readImage(target.url);
          const result = await prepareImage(source, config);
          if (!destination) {
            const href = URL.createObjectURL(result.blob);
            const link = document.createElement("a");
            link.href = href;
            link.download = `${name}.${result.extension}`;
            link.click();
            setTimeout(() => URL.revokeObjectURL(href), 60000);
            record(`已请求浏览器下载 · ${link.download}`);
            return;
          }
          const filename = await writeImage(destination, name, result);
          record(`已保存 · ${filename}${result.kept ? "（转换后更大，已保留原格式）" : ""}`);
        } catch (e) {
          reportError(e);
        } finally {
          pending.value--;
        }
      };
      writes = writes.then(perform, perform);
      await writes;
    } catch (e) {
      reportError(e);
    }
  }
  return {
    options,
    logs,
    directory,
    canPick: !!picker,
    settings,
    save,
    pick,
    pending,
    feedback,
    problem,
    notify,
  };
}
