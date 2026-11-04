<script setup lang="ts">
import AppButton from "@/components/base/AppButton.vue";
import AppEmptyState from "@/components/base/AppEmptyState.vue";
import AppPanel from "@/components/base/AppPanel.vue";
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
    ><select
      v-model="status"
      class="mb-4 min-h-10 rounded-lg border border-rx-border bg-rx-panel px-4 py-2 text-[13px] font-medium text-rx-text"
      aria-label="执行状态"
      @change="changeStatus"
    >
      <option value="">全部状态</option>
      <option v-for="s in statuses" :key="s">
        {{ s }}
      </option>
    </select>
    <AppPanel class="overflow-x-auto">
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
            <AppEmptyState as="td" colspan="4">暂无匹配的调用记录</AppEmptyState>
          </tr>
        </tbody>
      </table>
    </AppPanel>
    <div class="flex justify-end gap-2 mt-4">
      <AppButton
        :disabled="offset === 0 || loading"
        @click="
          offset -= 50;
          load();
        "
      >
        上一页
      </AppButton>
      <AppButton
        :disabled="calls.length < 50 || loading"
        @click="
          offset += 50;
          load();
        "
      >
        下一页
      </AppButton>
    </div></template
  >
</template>
