<script setup lang="ts">
import { X } from "lucide-vue-next";
import type { useServiceRegistry } from "@/composables/useServiceRegistry";
import PopupFrame from "@/popup/base/PopupFrame.vue";

const { model } = defineProps<{ model: ReturnType<typeof useServiceRegistry> }>();
const { projects, saving, formError, editing, formDialog, form, fillProjectUrl, save } = model;
</script>

<template>
  <PopupFrame v-model="formDialog" title="注册 MCP 服务" content-class="mcp-dialog" :busy="saving"
    ><form @submit.prevent="save">
      <header>
        <div>
          <p class="eyebrow">MCP REGISTRY</p>
          <h3 id="service-form-title">{{ editing ? "编辑服务" : "注册 MCP 服务" }}</h3>
        </div>
        <button
          class="icon-button"
          type="button"
          :disabled="saving"
          aria-label="关闭服务表单"
          @click="formDialog = false"
        >
          <X :size="18" />
        </button>
      </header>
      <div class="mcp-dialog-body">
        <p class="text-xs text-rx-muted mb-5">服务归属已有项目；请勿在说明或 URL 中填写凭证。</p>
        <fieldset :disabled="saving" class="mcp-form-grid">
          <label>服务名称<input v-model="form.name" maxlength="128" required></label
          ><label
            >客户端标识<input
              v-model="form.server_name"
              pattern="[a-z][a-z0-9_-]{0,63}"
              maxlength="64"
              placeholder="ranxin-blog-doc"
              required
            ><small>用于客户端配置，须唯一。</small></label
          ><label class="mcp-full"
            >归属项目<select v-model="form.project_id" required @change="fillProjectUrl">
              <option v-for="project in projects" :key="project.id" :value="project.id">
                {{ project.display_name }} · {{ project.domain }}
              </option>
            </select></label
          ><label class="mcp-full"
            >公开 Endpoint<input v-model="form.endpoint" type="url" maxlength="2048" required>
            <small>所属项目域名下的 HTTPS /mcp 地址。</small></label
          ><label
            >target Header<input
              v-model="form.target"
              maxlength="64"
              placeholder="不需要时留空"
            ></label
          ><label class="flex items-center !flex-row !gap-2 self-center"
            ><input v-model="form.enabled" type="checkbox" class="!w-auto">在接入目录中启用</label
          ><label class="mcp-full"
            >Canonical OAuth resource<input
              v-model="form.resource"
              type="url"
              maxlength="2048"
              required
            ><small>可与其他工具集共享；保持服务已定义的资源 URI，不自动拼接 target。</small></label
          ><label class="mcp-full"
            >说明<textarea v-model="form.description" maxlength="2000" rows="3" /></label
          >
        </fieldset>
        <div v-if="formError" class="notice" role="alert">{{ formError }}</div>
        <p class="text-xs text-rx-muted mt-4">
          关闭目录启用只会从接入配置候选中移除该项，不会停止容器、撤销凭证或阻止原地址访问。
        </p>
      </div>
      <footer>
        <button type="button" class="button" :disabled="saving" @click="formDialog = false">
          取消
        </button><button type="submit" class="button button-primary" :disabled="saving">
          {{ saving ? "保存中…" : "保存注册信息" }}
        </button>
      </footer>
    </form></PopupFrame
  >
</template>
