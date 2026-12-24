import { defineConfig } from "vite";
import { name } from "./package.json" with { type: "json" };
import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import vueJsx from "@vitejs/plugin-vue-jsx";
import AutoImport from "unplugin-auto-import/vite";
import Components from "unplugin-vue-components/vite";
import { NaiveUiResolver } from "unplugin-vue-components/resolvers";

// @ts-expect-error process is a nodejs global
const host = process.env.TAURI_DEV_HOST;

// https://vitejs.dev/config/
export default defineConfig(async () => ({
  build: {
    outDir: `dist/${name}-web`,
  },
  resolve: {
    alias: {
      "@": "/src",
      "@p": "/src/popup",
      "@r": "/src/rust",
      "@c": "/src/components",
      "@rust": "/src/rust",
    },
    extensions: [".ts", ".tsx", ".vue"],
  },
  plugins: [
    tailwindcss(),
    vue(),
    vueJsx(),
    AutoImport({
      imports: ["vue"],
      dts: "./src/types/auto-imports.d.ts", // 生成类型声明文件
      dtsMode: "overwrite",
      vueTemplate: true,
      // eslintrc: {
      //   enabled: true, // 可选：自动生成 ESLint 规则
      // },
    }),
    Components({
      dts: "./src/types/auto-imports-components.d.ts", // 生成类型声明文件
      resolvers: [NaiveUiResolver()],
      extensions: ["vue", "jsx", "tsx"],
      include: [
        /\.vue$/,
        /\.vue\?vue/,
        /\.vue\.[tj]sx?\?vue/, // for vue-loader with experimentalInlineMatchResource enabled
        /\.vue\?v=/,
        /\.jsx/,
        /\.tsx/,
      ],
      version: 3,
      allowOverrides: true,
    }),
  ],

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
