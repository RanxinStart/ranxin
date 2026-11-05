<script setup lang="ts">
import { X } from "lucide-vue-next";
import AppButton from "@/components/base/AppButton.vue";
import AppIconButton from "@/components/base/AppIconButton.vue";
import AppNotice from "@/components/base/AppNotice.vue";
import PopupFrame from "@/popup/base/PopupFrame.vue";
import type { McpToolDto } from "@/types/mcp";

const open = defineModel<boolean>("open", { required: true });
const scopes = defineModel<string>("scopes", { required: true });
const enabled = defineModel<boolean>("enabled", { required: true });
defineProps<{ selected: McpToolDto | null; admin: boolean; saving: boolean; error: string }>();
const emit = defineEmits<{ save: [] }>();
</script>

<template>
  <PopupFrame
    v-model="open"
    title="工具详情"
    content-class="w-[min(680px,calc(100vw-32px))] max-h-[calc(100dvh-40px)] rounded-xl border border-rx-border bg-rx-panel p-0 text-rx-text shadow-panel"
    :busy="saving"
    ><template v-if="selected"
      ><header
        class="flex shrink-0 items-start justify-between gap-4 border-b border-rx-border p-[18px] md:p-6"
      >
        <div>
          <p class="mb-3 text-[10px] font-semibold uppercase tracking-[2px] text-rx-primary">
            TOOL SNAPSHOT
          </p>
          <h3 id="tool-detail-title" class="text-[19px] font-semibold">
            {{ selected.title || selected.name }}
          </h3>
        </div>
        <AppIconButton label="关闭工具详情" @click="open = false">
          <X :size="18" />
        </AppIconButton>
      </header>
      <div class="min-h-0 flex-auto overflow-y-auto p-[18px] md:p-6">
        <p class="text-sm text-rx-muted mb-5">{{ selected.description }}</p>
        <div v-if="admin" class="grid grid-cols-1 gap-4 md:grid-cols-2 mb-5">
          <label class="flex min-w-0 flex-col gap-2 text-xs md:col-span-2"
            >所需 scope（空格分隔）<input
              v-model="scopes"
              placeholder="blog:read"
              class="w-full rounded-lg border border-rx-border bg-rx-bg px-3 py-2.5 text-rx-text"
            ></label
          ><label class="flex flex-row items-center gap-2 text-xs"
            ><input v-model="enabled" type="checkbox" class="w-auto">允许参与聚合</label
          >
          <AppNotice v-if="error" role="alert">{{ error }}</AppNotice>
        </div>
        <p class="text-xs text-rx-muted mb-2">INPUT SCHEMA</p>
        <pre
          class="overflow-auto rounded-lg border border-rx-border bg-rx-panel-elevated p-4.5 text-xs leading-[1.9]"
        >{{ JSON.stringify(selected.input_schema, null, 2) }}</pre>
        <p class="text-xs text-rx-muted mt-5 mb-2">OUTPUT SCHEMA</p>
        <pre
          class="overflow-auto rounded-lg border border-rx-border bg-rx-panel-elevated p-4.5 text-xs leading-[1.9]"
        >{{ JSON.stringify(selected.output_schema, null, 2) }}</pre>
      </div>
      <footer
        class="flex shrink-0 justify-end gap-2.5 border-t border-rx-border px-[18px] py-3.5 md:px-6 md:py-4"
      >
        <AppButton v-if="admin" variant="primary" :disabled="saving" @click="emit('save')">
          保存权限策略
        </AppButton>
        <AppButton @click="open = false">关闭</AppButton>
      </footer></template
    ></PopupFrame
  >
</template>
