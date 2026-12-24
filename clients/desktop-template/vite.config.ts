import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import config from "./src-tauri/tauri.conf.json" with { type: "json" };

const server = new URL(config.build.devUrl);
export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  envDir: false,
  define: { __DESKTOP_NAME__: JSON.stringify(config.productName) },
  clearScreen: false,
  server: {
    host: server.hostname,
    port: Number(server.port),
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**"] },
  },
});
