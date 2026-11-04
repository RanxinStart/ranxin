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
        target: process.env.CONTROL_DEV_API_URL || "http://127.0.0.1:4181",
        changeOrigin: true,
      },
      "^/oauth/(authorize|token|register|revoke|introspect|consent)$": {
        target: process.env.CONTROL_DEV_API_URL || "http://127.0.0.1:4181",
        changeOrigin: true,
      },
      "/.well-known/oauth-authorization-server": {
        target: process.env.CONTROL_DEV_API_URL || "http://127.0.0.1:4181",
        changeOrigin: true,
      },
    },
  },
});
