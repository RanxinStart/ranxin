import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    proxy: {
      "/api": {
        target: "https://tools.ranxin.cc",
        changeOrigin: true,
        secure: false,
      },
      // 本地开发时把 COS 图片同源化：COS 的 CORS 白名单只含 tools.ranxin.cc，
      // 127.0.0.1 下 fetch(cos_url) 会被拒，参考图拖拽拿不到 File。
      "/cos-proxy": {
        target: "https://cos.ranxin.cc",
        changeOrigin: true,
        secure: false,
        rewrite: (path) => path.replace(/^\/cos-proxy/, ""),
      },
    },
  },
});
