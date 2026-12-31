import { readdir } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, normalize, resolve } from "node:path";
import {
  isPerformanceMode,
  LOCAL_MODELS,
  type LocalModel,
  type ModelDownload,
} from "../../../../shared/local-models.ts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import { assertLocalOrigin, type Route, readJsonBody } from "../../router.ts";
import { loadRuntimeProfile } from "./deploy.ts";
import { downloadModel, fileInfo } from "./download.ts";
import { hostActivity } from "./host-activity.ts";
import { createModelLifecycle } from "./lifecycle.ts";
import { createMemoryCleanup, memoryCleanupRoute } from "./memory-cleanup.ts";
import { resources } from "./resources.ts";
import { storageUsage } from "./storage.ts";

export function defaultModelRoot(repositoryRoot: string) {
  return resolve(repositoryRoot, ".local", "local-models");
}

function isLocalFolder(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 512 &&
    !value.includes("\0") &&
    isAbsolute(value) &&
    !value.startsWith("\\\\") &&
    !value.startsWith("//") &&
    (process.platform !== "win32" || /^[a-z]:[\\/]/i.test(value))
  );
}

export async function inspectModel(root: string, model: LocalModel) {
  async function inspect(directory: string) {
    const files = await Promise.all(
      model.files.map(async ({ name, bytes }) => {
        const info = await fileInfo(join(directory, name));
        return {
          name,
          present: Boolean(info?.isFile() && info.size === bytes),
          existing: Boolean(info),
        };
      }),
    );
    return { id: model.id, directory, files };
  }
  const direct = await inspect(root);
  if (basename(root) === model.id || direct.files.every((file) => file.present)) return direct;
  const nested = await inspect(join(root, model.id));
  if (nested.files.some((file) => file.existing)) return nested;
  return direct.files.some((file) => file.existing) ? direct : nested;
}

export function localModelRoutes(
  repositoryRoot: string,
  trackBusy?: (check: () => boolean) => void,
  signal?: AbortSignal,
): Route[] {
  const defaultRoot = defaultModelRoot(repositoryRoot);
  let active: { key: string; controller: AbortController } | undefined;
  const downloads = new Map<string, ModelDownload>();
  const lifecycle = createModelLifecycle();
  const cleanup = createMemoryCleanup();
  const modelBusy = () => active !== undefined || lifecycle.busy();
  signal?.addEventListener(
    "abort",
    () => {
      active?.controller.abort();
      lifecycle.close();
    },
    { once: true },
  );
  trackBusy?.(() => modelBusy() || cleanup.busy());
  function downloadKey(id: string, directory: string) {
    return `${id}:${process.platform === "win32" ? directory.toLowerCase() : directory}`;
  }
  async function inventory(root: string) {
    return Promise.all(
      LOCAL_MODELS.map(async (model) => {
        const status = await inspectModel(root, model);
        const runtimeAvailable =
          model.runtime !== "research" &&
          (model.runtime !== "external" ||
            Boolean(await loadRuntimeProfile(repositoryRoot, model.id).catch(() => null)));
        return {
          ...status,
          runtimeAvailable,
          download: downloads.get(downloadKey(model.id, status.directory)),
          service: lifecycle.status(model.id),
        };
      }),
    );
  }
  return [
    memoryCleanupRoute(cleanup, modelBusy),
    {
      method: "GET",
      segments: ["api", "local-models", "resources"],
      async handler({ req }) {
        assertLocalOrigin(req);
        const storage = storageUsage();
        const activity = hostActivity();
        return jsonResult({
          ...(await resources()),
          ...lifecycle.snapshot(),
          storage,
          hostActivity: activity,
          memoryCleanup: { supported: cleanup.supported, blocked: modelBusy() || cleanup.busy() },
        });
      },
    },
    {
      method: "GET",
      segments: ["api", "local-models"],
      async handler({ req }) {
        assertLocalOrigin(req);
        return jsonResult({
          root: defaultRoot,
          models: await inventory(defaultRoot),
        });
      },
    },
    {
      method: "GET",
      segments: ["api", "local-models", "folder"],
      async handler({ req }) {
        assertLocalOrigin(req);
        return jsonResult({ defaultRoot });
      },
    },
    {
      method: "POST",
      segments: ["api", "local-models", "folder"],
      async handler({ req }) {
        assertLocalOrigin(req);
        if (
          req.headers["x-ranxin-action"] !== "browse-local-model-folders" ||
          (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin")
        ) {
          throw new AppError(403, "请从工作台打开目录选择器");
        }
        const body = (await readJsonBody(req, 8192)) as {
          root?: unknown;
          initial?: boolean;
        } | null;
        if (!isLocalFolder(body?.root)) throw new AppError(400, "请输入本机文件夹的绝对路径");
        let root = normalize(body.root);
        if (body.initial === true) {
          while (!(await fileInfo(root)) && dirname(root) !== root) root = dirname(root);
        }
        const entries = await readdir(root, { withFileTypes: true }).catch(() => {
          throw new AppError(400, "无法读取这个文件夹，请检查路径和访问权限");
        });
        const folders = entries
          .filter((entry) => entry.isDirectory())
          .sort((a, b) => a.name.localeCompare(b.name, "zh-CN"))
          .map(({ name }) => ({ name, path: join(root, name) }));
        const parent = dirname(root);
        return jsonResult({ root, parent: parent === root ? null : parent, folders });
      },
    },
    {
      method: "POST",
      segments: ["api", "local-models"],
      async handler({ req }) {
        assertLocalOrigin(req);
        if (
          req.headers["x-ranxin-action"] !== "local-models" ||
          (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin")
        ) {
          throw new AppError(403, "请从工作台执行模型操作");
        }
        const body = (await readJsonBody(req, 8192)) as {
          root?: unknown;
          download?: unknown;
          cancel?: unknown;
          start?: unknown;
          stop?: unknown;
          instance?: unknown;
          provider?: unknown;
          mode?: unknown;
        } | null;
        if (!isLocalFolder(body?.root)) throw new AppError(400, "请选择本机文件夹");
        const root = normalize(body.root);
        const models = await inventory(root);
        const actions = [body.download, body.cancel, body.start, body.stop].filter(
          (value) => value !== undefined,
        );
        if (actions.length > 1) throw new AppError(400, "每次只接受一个模型操作");
        if ((body.start !== undefined || body.download !== undefined) && cleanup.busy()) {
          throw new AppError(409, "正在清理内存，请完成后再启动或下载模型。");
        }
        if (actions.length === 1) {
          const model = LOCAL_MODELS.find(({ id }) => id === actions[0]);
          const status = models.find(({ id }) => id === actions[0]);
          if (!model || !status) throw new AppError(404, "模型未登记");
          const directory = status.directory;
          const key = downloadKey(model.id, directory);
          if (body.stop !== undefined) {
            status.service = lifecycle.stop(model.id, body.instance);
          } else if (body.start !== undefined) {
            if (body.mode !== undefined && !isPerformanceMode(body.mode))
              throw new AppError(400, "不支持的性能模式");
            if (!status.runtimeAvailable) throw new AppError(409, "请先部署已登记的适配器");
            if (active?.key === key || !status.files.every(({ present }) => present)) {
              throw new AppError(409, "模型文件尚未就绪");
            }
            if (
              body.provider !== undefined &&
              body.provider !== "cpu" &&
              body.provider !==
                (model.runtime === "galtransl" ||
                model.runtime === "moss" ||
                model.runtime === "qwen-chat" ||
                model.runtime === "lfm-chat"
                  ? "cuda"
                  : "dml")
            ) {
              throw new AppError(400, "不支持所选计算设备");
            }
            if (body.provider === "dml" && process.platform !== "win32") {
              throw new AppError(400, "DirectML 仅支持 Windows");
            }
            status.service = lifecycle.start(
              model,
              root,
              body.provider === "cuda" ? "cuda" : body.provider === "dml" ? "dml" : "cpu",
              body.mode ?? "balanced",
            );
          } else if (body.cancel !== undefined) {
            if (active?.key !== key || !status.download)
              throw new AppError(409, "该模型没有正在进行的下载");
            status.download.state = "cancelling";
            active.controller.abort();
          } else {
            if (active) throw new AppError(409, "已有模型正在下载");
            const controller = new AbortController();
            const progress: ModelDownload = {
              state: "verifying",
              bytes: 0,
              totalBytes: model.files.reduce((sum, file) => sum + file.bytes, 0),
            };
            active = { key, controller };
            status.download = progress;
            downloads.delete(key);
            downloads.set(key, progress);
            if (downloads.size > 32) {
              const oldest = downloads.keys().next().value;
              if (oldest) downloads.delete(oldest);
            }
            void downloadModel(directory, model, progress, controller.signal)
              .then(
                () => {
                  progress.state = "completed";
                },
                (error: unknown) => {
                  progress.state = controller.signal.aborted ? "cancelled" : "failed";
                  if (!controller.signal.aborted)
                    progress.error = error instanceof Error ? error.message : "下载失败";
                },
              )
              .finally(() => {
                active = undefined;
              });
          }
        }
        return jsonResult({ root, models });
      },
    },
  ];
}
