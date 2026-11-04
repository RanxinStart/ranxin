<script setup lang="ts">
import type { useGovernancePanel } from "@/composables/useGovernancePanel";
import PopupFrame from "@/popup/base/PopupFrame.vue";

const { model } = defineProps<{ model: ReturnType<typeof useGovernancePanel> }>();
const { busy, error, form, dialog, search, available, save } = model;
</script>

<template>
  <PopupFrame v-model="dialog" title="工具组" content-class="mcp-dialog" :busy="busy"
    ><form @submit.prevent="save">
      <header>
        <h3 id="profile-title">{{ form.id ? "编辑" : "新建" }}工具组</h3>
        <button type="button" class="button" @click="dialog = false">关闭</button>
      </header>
      <div class="mcp-dialog-body">
        <div class="mcp-form-grid">
          <label>名称<input v-model="form.name" required maxlength="128"></label
          ><label
            >入口标识<input
              v-model="form.slug"
              required
              pattern="[a-z][a-z0-9-]{0,47}"
              maxlength="48"
            ></label
          ><label class="mcp-full"
            >说明<textarea v-model="form.description" maxlength="2000"></textarea></label
          ><label class="!flex-row"
            ><input v-model="form.enabled" type="checkbox" class="!w-auto">启用入口</label
          ><label class="mcp-full"
            >查找成员工具<input v-model="search" placeholder="工具名称或服务"></label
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
        <p v-if="error" role="alert" class="notice">{{ error }}</p>
      </div>
      <footer>
        <span class="text-xs text-rx-muted mr-auto">已选 {{ form.tool_ids.length }} 项</span
        ><button type="submit" class="button button-primary" :disabled="busy">保存工具组</button>
      </footer>
    </form></PopupFrame
  >
</template>
