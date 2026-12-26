import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import { DEV_API_ORIGIN, DEV_UI_PORT } from "../shared/ports";
import { runtimeMeta, sourceFingerprint } from "../shared/runtime-version";
import { componentUsageIndex } from "./componentUsageIndex";

export default defineConfig(({ command }) => {
  const source =
    command === "build"
      ? sourceFingerprint(
          fileURLToPath(new URL("..", import.meta.url)),
          fileURLToPath(new URL("../..", import.meta.url)),
          "frontend",
        )
      : null;
  const build = source ? { source, builtAt: new Date().toISOString() } : null;
  const webPort = { host: "127.0.0.1", port: DEV_UI_PORT, strictPort: true };
  const proxy = {
    "/api": { target: DEV_API_ORIGIN, changeOrigin: false },
    "/files": { target: DEV_API_ORIGIN, changeOrigin: false },
  };
  return {
    define: { __WORKBENCH_BUILD__: JSON.stringify(build) },
    plugins: [
      vue(),
      tailwindcss(),
      componentUsageIndex(fileURLToPath(new URL("./src", import.meta.url))),
      {
        name: "workbench-build-stamp",
        transformIndexHtml: () =>
          build
            ? [
                {
                  tag: "meta",
                  attrs: { name: runtimeMeta, content: build.source + "|" + build.builtAt },
                  injectTo: "head",
                },
              ]
            : [],
      },
    ],
    // 已打开的窗口可能仍引用上一版按需加载的文件。
    build: { emptyOutDir: false },
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
        "@shared": fileURLToPath(new URL("../shared", import.meta.url)),
      },
    },
    server: {
      ...webPort,
      proxy: process.env.WORKBENCH_DESKTOP_MODE === "live" ? undefined : proxy,
    },
    preview: { ...webPort, proxy },
  };
});
