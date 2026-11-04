<script setup lang="ts">
import { X } from "lucide-vue-next";
import PopupFrame from "@/popup/base/PopupFrame.vue";
import type { McpToolDto } from "@/types/mcp";

const open = defineModel<boolean>("open", { required: true });
const scopes = defineModel<string>("scopes", { required: true });
const enabled = defineModel<boolean>("enabled", { required: true });
defineProps<{ selected: McpToolDto | null; admin: boolean; saving: boolean; error: string }>();
const emit = defineEmits<{ save: [] }>();
</script>

<template>
  <PopupFrame v-model="open" title="工具详情" content-class="mcp-dialog" :busy="saving"
    ><template v-if="selected"
      ><header>
        <div>
          <p class="eyebrow">TOOL SNAPSHOT</p>
          <h3 id="tool-detail-title">{{ selected.title || selected.name }}</h3>
        </div>
        <button type="button" class="icon-button" aria-label="关闭工具详情" @click="open = false">
          <X :size="18" />
        </button>
      </header>
      <div class="mcp-dialog-body">
        <p class="text-sm text-rx-muted mb-5">{{ selected.description }}</p>
        <div v-if="admin" class="mcp-form-grid mb-5">
          <label class="mcp-full"
            >所需 scope（空格分隔）<input v-model="scopes" placeholder="blog:read"></label
          ><label class="!flex-row"
            ><input v-model="enabled" type="checkbox" class="!w-auto">允许参与聚合</label
          >
          <p v-if="error" role="alert" class="notice">{{ error }}</p>
        </div>
        <p class="text-xs text-rx-muted mb-2">INPUT SCHEMA</p>
        <pre class="mcp-code">{{ JSON.stringify(selected.input_schema, null, 2) }}</pre>
        <p class="text-xs text-rx-muted mt-5 mb-2">OUTPUT SCHEMA</p>
        <pre class="mcp-code">{{ JSON.stringify(selected.output_schema, null, 2) }}</pre>
      </div>
      <footer>
        <button
          type="button"
          v-if="admin"
          class="button button-primary"
          :disabled="saving"
          @click="emit('save')"
        >
          保存权限策略
        </button><button type="button" class="button" @click="open = false">关闭</button>
      </footer></template
    ></PopupFrame
  >
</template>
