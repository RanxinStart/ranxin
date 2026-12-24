import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import Components from 'unplugin-vue-components/vite'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join, resolve } from 'path'
import dayjs from 'dayjs'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const pkg = JSON.parse(readFileSync(join(__dirname, 'package.json'), 'utf-8'))

const dependencies = Object.keys(pkg.dependencies || {})

const proxyTarget = {
  target: 'https://memory.ranxin.cc',
  changeOrigin: true,
  secure: false,
}

export default defineConfig({
  plugins: [
    vue(),
    tailwindcss(),
    Components({
      dirs: ['src/components'],
      dts: true,
    }),
  ],
  base: '/',
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_TIME__: JSON.stringify(dayjs().format('YYYY-MM-DD HH:mm'))
  },
  server: {
    port: 8888,
    proxy: {
      '/api': proxyTarget,
      '/mcp': proxyTarget,
      '/health': proxyTarget,
    },
  },
  build: {
    rolldownOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            for (const dep of dependencies) {
              if (id.includes(dep)) {
                return `vendor-${dep}`
              }
            }
            return 'vendor'
          }

          if (id.includes('src/views/')) {
            const match = id.match(/src\/views\/([^/]+)\.vue/)
            if (match) {
              const name = match[1].replace(/View$/, '').toLowerCase()
              return `router-${name}`
            }
          }

          if (id.includes('src/router')) {
            return 'router-main'
          }
        },
      },
    },
  },
})
