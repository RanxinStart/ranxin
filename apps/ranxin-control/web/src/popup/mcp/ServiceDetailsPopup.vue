<script setup lang="ts">
import { Pencil, X } from "@lucide/vue";
import { computed } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import AppIconButton from "@/components/base/AppIconButton.vue";
import type { useServiceRegistry } from "@/composables/useServiceRegistry";
import PopupFrame from "@/popup/base/PopupFrame.vue";

const { model } = defineProps<{ model: ReturnType<typeof useServiceRegistry> }>();
const { selected, detailDialog, canManage, health, editSelected, askUnregister } = model;
const statusItems = computed(() => {
  const service = selected.value;
  if (!service) return [];
  return [
    { label: "协议可达", value: service.protocol_status },
    { label: "授权检查", value: service.authorization_status },
    { label: "工具同步", value: service.sync_status },
  ];
});
</script>

<template>
  <PopupFrame
    v-model="detailDialog"
    title="MCP 服务详情"
    content-class="w-[min(680px,calc(100vw-32px))] max-h-[calc(100dvh-40px)] rounded-xl border border-rx-border bg-rx-panel p-0 text-rx-text shadow-panel"
    ><template v-if="selected"
      ><header
        class="flex shrink-0 items-start justify-between gap-4 border-b border-rx-border p-[18px] md:p-6"
      >
        <div>
          <p class="mb-3 text-[10px] font-semibold uppercase tracking-[2px] text-rx-primary">
            SERVICE DETAIL
          </p>
          <h3 id="service-detail-title" class="text-[19px] font-semibold">{{ selected.name }}</h3>
        </div>
        <AppIconButton label="关闭服务详情" @click="detailDialog = false">
          <X :size="18" />
        </AppIconButton>
      </header>
      <div class="min-h-0 flex-auto overflow-y-auto p-[18px] md:p-6">
        <div class="grid grid-cols-3 gap-3 mb-5">
          <div
            v-for="item in statusItems"
            :key="item.label"
            class="flex-1 rounded-[10px] border border-rx-border bg-rx-panel px-4 py-3 text-center"
          >
            <p class="text-xs text-rx-muted">{{ item.label }}</p>
            <p class="text-sm mt-2">{{ health(item.value) }}</p>
          </div>
        </div>
        <dl
          class="grid grid-cols-[88px_minmax(0,1fr)] gap-3 text-xs md:grid-cols-[120px_minmax(0,1fr)]"
        >
          <dt class="text-rx-muted">归属项目</dt>
          <dd class="m-0 break-words">{{ selected.project_name }}</dd>
          <dt class="text-rx-muted">客户端标识</dt>
          <dd class="m-0 break-words">{{ selected.server_name }}</dd>
          <dt class="text-rx-muted">Endpoint</dt>
          <dd class="m-0 break-words">{{ selected.endpoint }}</dd>
          <dt class="text-rx-muted">target</dt>
          <dd class="m-0 break-words">{{ selected.target || "缺省" }}</dd>
          <dt class="text-rx-muted">resource</dt>
          <dd class="m-0 break-words">{{ selected.resource }}</dd>
          <template v-if="selected.sync_error">
            <dt class="text-rx-muted">同步失败原因</dt>
            <dd class="m-0 break-words font-mono text-rx-danger">{{ selected.sync_error }}</dd>
          </template>
          <dt class="text-rx-muted">最近成功同步</dt>
          <dd class="m-0 break-words">
            {{
              selected.last_synced_at
                ? new Date(selected.last_synced_at).toLocaleString("zh-CN")
                : "尚未同步"
            }}
          </dd>
          <dt class="text-rx-muted">说明</dt>
          <dd class="m-0 break-words">{{ selected.description || "—" }}</dd>
        </dl>
      </div>
      <footer
        class="flex shrink-0 justify-end gap-2.5 border-t border-rx-border px-[18px] py-3.5 md:px-6 md:py-4"
      >
        <AppButton @click="detailDialog = false">关闭</AppButton
        ><button
          v-if="canManage"
          type="button"
          class="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-rx-border bg-rx-panel px-4 py-2 text-[13px] font-medium text-rx-danger transition-colors hover:bg-rx-panel-elevated disabled:cursor-not-allowed disabled:opacity-50"
          @click="askUnregister"
        >
          注销登记
        </button><AppButton v-if="canManage" variant="primary" @click="editSelected">
          <Pencil :size="15" />编辑注册信息
        </AppButton>
      </footer></template
    ></PopupFrame
  >
</template>
