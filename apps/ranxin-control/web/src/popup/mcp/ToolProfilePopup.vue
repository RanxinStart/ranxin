<script setup lang="ts">
import AppButton from "@/components/base/AppButton.vue";
import AppNotice from "@/components/base/AppNotice.vue";
import type { useGovernancePanel } from "@/composables/useGovernancePanel";
import PopupFrame from "@/popup/base/PopupFrame.vue";

const { model } = defineProps<{ model: ReturnType<typeof useGovernancePanel> }>();
const { busy, error, form, dialog, search, available, save } = model;
</script>

<template>
  <PopupFrame
    v-model="dialog"
    title="工具组"
    content-class="w-[min(680px,calc(100vw-32px))] max-h-[calc(100dvh-40px)] rounded-xl border border-rx-border bg-rx-panel p-0 text-rx-text shadow-panel"
    :busy="busy"
    ><form class="flex min-h-0 flex-col" @submit.prevent="save">
      <header
        class="flex shrink-0 items-start justify-between gap-4 border-b border-rx-border p-[18px] md:p-6"
      >
        <h3 id="profile-title" class="text-[19px] font-semibold">
          {{ form.id ? "编辑" : "新建" }}工具组
        </h3>
        <AppButton @click="dialog = false">关闭</AppButton>
      </header>
      <div class="min-h-0 flex-auto overflow-y-auto p-[18px] md:p-6">
        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label class="flex min-w-0 flex-col gap-2 text-xs"
            >名称<input
              v-model="form.name"
              required
              maxlength="128"
              class="w-full rounded-lg border border-rx-border bg-rx-bg px-3 py-2.5 text-rx-text"
            ></label
          ><label class="flex min-w-0 flex-col gap-2 text-xs"
            >入口标识<input
              v-model="form.slug"
              required
              pattern="[a-z][a-z0-9-]{0,47}"
              maxlength="48"
              class="w-full rounded-lg border border-rx-border bg-rx-bg px-3 py-2.5 text-rx-text"
            ></label
          ><label class="flex min-w-0 flex-col gap-2 text-xs md:col-span-2"
            >说明<textarea
              v-model="form.description"
              maxlength="2000"
              class="w-full rounded-lg border border-rx-border bg-rx-bg px-3 py-2.5 text-rx-text"
            ></textarea></label
          ><label class="flex flex-row items-center gap-2 text-xs"
            ><input v-model="form.enabled" type="checkbox" class="w-auto">启用入口</label
          ><label class="flex min-w-0 flex-col gap-2 text-xs md:col-span-2"
            >查找成员工具<input
              v-model="search"
              placeholder="工具名称或服务"
              class="w-full rounded-lg border border-rx-border bg-rx-bg px-3 py-2.5 text-rx-text"
            ></label
          >
        </div>
        <div class="max-h-72 overflow-y-auto mt-4">
          <label v-for="t in available" :key="t.id" class="flex gap-3 p-3 border-b border-rx-border"
            ><input v-model="form.tool_ids" type="checkbox" :value="t.id">
            <span class="text-xs"
              ><code>{{ t.server_name }}__{{ t.name }}</code
              ><small class="block text-rx-muted mt-1"
                >{{ t.required_scopes.join(", ") || "未映射权限，暂不可调用" }}
                · {{ t.snapshot_stale ? "快照待复核" : t.enabled ? "启用" : "工具停用" }}</small
              ></span
            ></label
          >
        </div>
        <AppNotice v-if="error" role="alert">{{ error }}</AppNotice>
      </div>
      <footer
        class="flex shrink-0 justify-end gap-2.5 border-t border-rx-border px-[18px] py-3.5 md:px-6 md:py-4"
      >
        <span class="text-xs text-rx-muted mr-auto">已选 {{ form.tool_ids.length }} 项</span
        ><AppButton type="submit" variant="primary" :disabled="busy">保存工具组</AppButton>
      </footer>
    </form></PopupFrame
  >
</template>
