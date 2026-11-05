<script setup lang="ts">
import { X } from "lucide-vue-next";
import AppButton from "@/components/base/AppButton.vue";
import AppIconButton from "@/components/base/AppIconButton.vue";
import AppNotice from "@/components/base/AppNotice.vue";
import type { useServiceRegistry } from "@/composables/useServiceRegistry";
import PopupFrame from "@/popup/base/PopupFrame.vue";

const { model } = defineProps<{ model: ReturnType<typeof useServiceRegistry> }>();
const { projects, saving, formError, editing, formDialog, form, fillProjectUrl, save } = model;
</script>

<template>
  <PopupFrame
    v-model="formDialog"
    title="注册 MCP 服务"
    content-class="w-[min(680px,calc(100vw-32px))] max-h-[calc(100dvh-40px)] rounded-xl border border-rx-border bg-rx-panel p-0 text-rx-text shadow-panel"
    :busy="saving"
    ><form class="flex min-h-0 flex-col" @submit.prevent="save">
      <header
        class="flex shrink-0 items-start justify-between gap-4 border-b border-rx-border p-[18px] md:p-6"
      >
        <div>
          <p class="mb-3 text-[10px] font-semibold uppercase tracking-[2px] text-rx-primary">
            MCP REGISTRY
          </p>
          <h3 id="service-form-title" class="text-[19px] font-semibold">
            {{ editing ? "编辑服务" : "注册 MCP 服务" }}
          </h3>
        </div>
        <AppIconButton label="关闭服务表单" :disabled="saving" @click="formDialog = false">
          <X :size="18" />
        </AppIconButton>
      </header>
      <div class="min-h-0 flex-auto overflow-y-auto p-[18px] md:p-6">
        <p class="text-xs text-rx-muted mb-5">服务归属已有项目；请勿在说明或 URL 中填写凭证。</p>
        <fieldset :disabled="saving" class="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label class="flex min-w-0 flex-col gap-2 text-xs"
            >服务名称<input
              v-model="form.name"
              maxlength="128"
              required
              class="w-full rounded-lg border border-rx-border bg-rx-bg px-3 py-2.5 text-rx-text"
            ></label
          ><label class="flex min-w-0 flex-col gap-2 text-xs"
            >客户端标识<input
              v-model="form.server_name"
              pattern="[a-z][a-z0-9_-]{0,63}"
              maxlength="64"
              placeholder="ranxin-blog-doc"
              required
              class="w-full rounded-lg border border-rx-border bg-rx-bg px-3 py-2.5 text-rx-text"
            ><small class="text-[11px] text-rx-muted">用于客户端配置，须唯一。</small></label
          ><label class="flex min-w-0 flex-col gap-2 text-xs md:col-span-2"
            >归属项目<select
              v-model="form.project_id"
              required
              class="w-full rounded-lg border border-rx-border bg-rx-bg px-3 py-2.5 text-rx-text"
              @change="fillProjectUrl"
            >
              <option v-for="project in projects" :key="project.id" :value="project.id">
                {{ project.display_name }} · {{ project.domain }}
              </option>
            </select></label
          ><label class="flex min-w-0 flex-col gap-2 text-xs md:col-span-2"
            >公开 Endpoint<input
              v-model="form.endpoint"
              type="url"
              maxlength="2048"
              required
              class="w-full rounded-lg border border-rx-border bg-rx-bg px-3 py-2.5 text-rx-text"
            >
            <small class="text-[11px] text-rx-muted"
              >所属项目域名下的 HTTPS /mcp 地址。</small
            ></label
          ><label class="flex min-w-0 flex-col gap-2 text-xs"
            >target Header<input
              v-model="form.target"
              maxlength="64"
              placeholder="不需要时留空"
              class="w-full rounded-lg border border-rx-border bg-rx-bg px-3 py-2.5 text-rx-text"
            ></label
          ><label class="flex flex-row items-center gap-2 text-xs self-center"
            ><input v-model="form.enabled" type="checkbox" class="w-auto">在接入目录中启用</label
          ><label class="flex min-w-0 flex-col gap-2 text-xs md:col-span-2"
            >Canonical OAuth resource<input
              v-model="form.resource"
              type="url"
              maxlength="2048"
              required
              class="w-full rounded-lg border border-rx-border bg-rx-bg px-3 py-2.5 text-rx-text"
            ><small class="text-[11px] text-rx-muted"
              >可与其他工具集共享；保持服务已定义的资源 URI，不自动拼接 target。</small
            ></label
          ><label class="flex min-w-0 flex-col gap-2 text-xs md:col-span-2"
            >说明<textarea
              v-model="form.description"
              maxlength="2000"
              rows="3"
              class="w-full rounded-lg border border-rx-border bg-rx-bg px-3 py-2.5 text-rx-text"
            /></label
          >
        </fieldset>
        <AppNotice v-if="formError" role="alert">{{ formError }}</AppNotice>
        <p class="text-xs text-rx-muted mt-4">
          关闭目录启用只会从接入配置候选中移除该项，不会停止容器、撤销凭证或阻止原地址访问。
        </p>
      </div>
      <footer
        class="flex shrink-0 justify-end gap-2.5 border-t border-rx-border px-[18px] py-3.5 md:px-6 md:py-4"
      >
        <AppButton :disabled="saving" @click="formDialog = false">取消</AppButton
        ><AppButton type="submit" variant="primary" :disabled="saving">
          {{ saving ? "保存中…" : "保存注册信息" }}
        </AppButton>
      </footer>
    </form></PopupFrame
  >
</template>
