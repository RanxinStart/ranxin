import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import { runtimeMeta, sourceFingerprint } from "../shared/runtime-version";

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
  return {
    define: { __WORKBENCH_BUILD__: JSON.stringify(build) },
    plugins: [
      vue(),
      tailwindcss(),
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
      host: "127.0.0.1",
      port: 4311,
      strictPort: true,
      proxy:
        process.env.WORKBENCH_DESKTOP_MODE === "live"
          ? undefined
          : {
              "/api": {
                target: `http://127.0.0.1:${process.env.WORKBENCH_PORT ?? 4320}`,
                changeOrigin: false,
              },
              "/files": {
                target: `http://127.0.0.1:${process.env.WORKBENCH_PORT ?? 4320}`,
                changeOrigin: false,
              },
            },
    },
  };
});
