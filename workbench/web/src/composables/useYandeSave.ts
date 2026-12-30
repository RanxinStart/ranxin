import { useStorage, useTimeoutFn } from "@vueuse/core";
import { ref, shallowRef } from "vue";
import { errorMessage } from "@/api";
import { usePreference } from "@/lib/desktopPreferences";
import { downloadFile, downloadMessage } from "@/lib/fileDownload";
import { readYandeImage } from "@/lib/yandeMedia";
import {
  defaultSaveOptions,
  imageName,
  migrateSaveOptions,
  prepareImage,
  type SaveOptions,
  type SaveTarget,
  writeImage,
} from "@/lib/yandeSave";
import {
  forgetDirectory,
  readDirectory,
  rememberDirectory,
  type SaveDirectory,
} from "@/lib/yandeStorage";

type DirectoryPicker = (opts: { mode: "readwrite" }) => Promise<SaveDirectory>;
const picker = (window as Window & { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker;
const mode = { mode: "readwrite" } as const;
type SaveLog = { time: string; text: string; failed: boolean };

// 同一窗口中连续保存同名文件也按点击顺序写入。
let writes = Promise.resolve();
export function useYandeSave() {
  const options = usePreference<SaveOptions>(
    "ranxin:yande:save:v1",
    { ...defaultSaveOptions },
    { mergeDefaults: true },
  );
  const migrated = migrateSaveOptions(options.value);
  if (migrated !== options.value) options.value = migrated;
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
  let selection = 0;
  const restoreFailed = ref(false);
  const restored = readDirectory()
    .then((dir) => {
      if (selection === 0) directory.value = dir;
    })
    .catch(() => {
      if (!selection) {
        restoreFailed.value = true;
        notify("无法读取保存设置，请在快捷保存设置中确认位置", true);
      }
    });
  async function chooseDirectory() {
    if (!picker) throw Error("当前窗口不支持选择文件夹");
    const dir = await picker.call(window, mode);
    await rememberDirectory(dir);
    selection++;
    restoreFailed.value = false;
    directory.value = dir;
    return dir;
  }
  async function useDownloads() {
    try {
      await forgetDirectory();
      selection++;
      restoreFailed.value = false;
      directory.value = undefined;
      notify("已使用系统下载目录");
    } catch (e) {
      reportError(e);
    }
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
      await restored;
      if (restoreFailed.value) throw Error("无法读取保存设置，请重新选择保存位置");
      const destination = directory.value;
      if (destination && (await destination.queryPermission(mode)) !== "granted")
        throw Error("自定义目录权限已失效，请在保存设置中重新选择文件夹或切回系统下载目录");
      pending.value++;
      stop();
      feedback.value = "";
      const perform = async () => {
        try {
          const source = await readYandeImage(target.url);
          const result = await prepareImage(source, config);
          if (!destination) {
            const saved = await downloadFile(`${name}.${result.extension}`, result.blob);
            record(downloadMessage(saved) + (result.kept ? "（转换后更大，已保留原格式）" : ""));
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
    useDownloads,
    restoreFailed,
    pending,
    feedback,
    problem,
    notify,
  };
}
