<script setup lang="ts">
import { Pencil, X } from "lucide-vue-next";
import { computed } from "vue";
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
  <PopupFrame v-model="detailDialog" title="MCP 服务详情" content-class="mcp-dialog"
    ><template v-if="selected"
      ><header>
        <div>
          <p class="eyebrow">SERVICE DETAIL</p>
          <h3 id="service-detail-title">{{ selected.name }}</h3>
        </div>
        <button
          type="button"
          class="icon-button"
          aria-label="关闭服务详情"
          @click="detailDialog = false"
        >
          <X :size="18" />
        </button>
      </header>
      <div class="mcp-dialog-body">
        <div class="grid grid-cols-3 gap-3 mb-5">
          <div v-for="item in statusItems" :key="item.label" class="relation-node">
            <p class="text-xs text-rx-muted">{{ item.label }}</p>
            <p class="text-sm mt-2">{{ health(item.value) }}</p>
          </div>
        </div>
        <dl class="mcp-definition">
          <dt>归属项目</dt>
          <dd>{{ selected.project_name }}</dd>
          <dt>客户端标识</dt>
          <dd>{{ selected.server_name }}</dd>
          <dt>Endpoint</dt>
          <dd>{{ selected.endpoint }}</dd>
          <dt>target</dt>
          <dd>{{ selected.target || "缺省" }}</dd>
          <dt>resource</dt>
          <dd>{{ selected.resource }}</dd>
          <dt>最近成功同步</dt>
          <dd>
            {{
              selected.last_synced_at
                ? new Date(selected.last_synced_at).toLocaleString("zh-CN")
                : "尚未同步"
            }}
          </dd>
          <dt>说明</dt>
          <dd>{{ selected.description || "—" }}</dd>
        </dl>
      </div>
      <footer>
        <button type="button" class="button" @click="detailDialog = false">关闭</button
        ><button
          type="button"
          v-if="canManage"
          class="button text-rx-danger"
          @click="askUnregister"
        >
          注销登记
        </button><button
          type="button"
          v-if="canManage"
          class="button button-primary"
          @click="editSelected"
        >
          <Pencil :size="15" />编辑注册信息
        </button>
      </footer></template
    ></PopupFrame
  >
</template>
