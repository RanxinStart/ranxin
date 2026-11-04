<script setup lang="ts">
import type { useGovernancePanel } from "@/composables/useGovernancePanel";

const { model, mode } = defineProps<{
  model: ReturnType<typeof useGovernancePanel>;
  mode: "sync" | "profiles" | "calls";
}>();
const { calls, loading, offset, status, load } = model;
const statuses = ["pending", "succeeded", "failed", "cancelled", "skipped", "abandoned"];

function changeStatus() {
  offset.value = 0;
  void load();
}
</script>

<template>
  <template v-if="mode === 'calls'"
    ><select v-model="status" class="button mb-4" aria-label="执行状态" @change="changeStatus">
      <option value="">全部状态</option>
      <option v-for="s in statuses" :key="s">
        {{ s }}
      </option>
    </select>
    <div class="panel overflow-x-auto">
      <table class="w-full text-left">
        <thead>
          <tr>
            <th>工具 / 时间</th>
            <th>用户 / 客户端</th>
            <th>授权</th>
            <th>执行 / 耗时</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="c in calls" :key="c.id">
            <td>
              <code>{{ c.tool_name }}</code>
              <p class="text-xs text-rx-muted mt-1">
                {{ new Date(c.created_at).toLocaleString() }}
              </p>
            </td>
            <td>
              {{ c.subject_name }}
              <p class="text-xs text-rx-muted mt-1">{{ c.client_id }}</p>
            </td>
            <td>{{ c.authorization_status }}</td>
            <td>
              {{ c.execution_status }} · {{ c.duration_ms }} ms
              <p class="text-xs text-rx-muted">{{ c.error_code }}</p>
            </td>
          </tr>
          <tr v-if="!calls.length">
            <td colspan="4" class="empty-state">暂无匹配的调用记录</td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="flex justify-end gap-2 mt-4">
      <button
        type="button"
        class="button"
        :disabled="offset === 0 || loading"
        @click="
          offset -= 50;
          load();
        "
      >
        上一页
      </button><button
        type="button"
        class="button"
        :disabled="calls.length < 50 || loading"
        @click="
          offset += 50;
          load();
        "
      >
        下一页
      </button>
    </div></template
  >
</template>
