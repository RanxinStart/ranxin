<template>
  <div class="p-6">
    <h2 class="text-xl font-semibold mb-4">资产中心</h2>
    <p class="text-gray-600 text-sm mb-6">
      多项目数据库资产管理。左侧项目树展开库/表，右侧查看结构与数据。
    </p>

    <div class="bg-white rounded-lg shadow p-6">
      <button
        @click="loadAssets"
        class="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 text-sm"
      >
        刷新资产列表
      </button>

      <div v-if="assets.length === 0" class="text-center text-gray-400 py-8">
        暂无资产，点击上方按钮加载
      </div>

      <table v-else class="w-full mt-4 text-sm">
        <thead class="bg-gray-50">
          <tr>
            <th class="text-left p-2">项目</th>
            <th class="text-left p-2">数据库</th>
            <th class="text-left p-2">主机</th>
            <th class="text-left p-2">类型</th>
            <th class="text-left p-2">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="a in assets" :key="a.id" class="border-t hover:bg-gray-50">
            <td class="p-2">{{ a.project_name }}</td>
            <td class="p-2 font-mono">{{ a.db_schema }}</td>
            <td class="p-2 font-mono text-xs">{{ a.db_host }}:{{ a.db_port }}</td>
            <td class="p-2">{{ a.db_kind }}</td>
            <td class="p-2">
              <RouterLink :to="`/assets/${a.id}`" class="text-blue-600 hover:underline">
                查看
              </RouterLink>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { assetApi } from '@/api'

const assets = ref<any[]>([])

async function loadAssets() {
  try {
    const res = await assetApi.list()
    assets.value = res.data
  } catch (e) {
    console.error('load assets failed', e)
  }
}
</script>
