<script setup lang="ts">
import { Braces, Check, Copy, X } from "lucide-vue-next";
import type { useApiKeyManagement } from "@/composables/useApiKeyManagement";
import ConfirmDialog from "@/popup/base/ConfirmDialog.vue";
import PopupFrame from "@/popup/base/PopupFrame.vue";

const { model } = defineProps<{ model: ReturnType<typeof useApiKeyManagement> }>();
const {
  showCreate,
  clientName,
  creating,
  createdKey,
  createError,
  grantResource,
  grantTarget,
  grantScopes,
  validDays,
  resources,
  availableScopes,
  rotateClientTarget,
  rotateClient,
  copied,
  openMcpModal,
  closeCreate,
  submitCreate,
  copyKey,
} = model;
</script>

<template>
  <ConfirmDialog
    :model-value="!!rotateClientTarget"
    title="轮换客户端 Key"
    message="立即吊销旧 Key，保留授权和到期日。新明文只在成功后显示，请更新客户端配置。"
    confirm-text="轮换并吊销旧 Key"
    :loading="creating"
    @update:model-value="!$event && (rotateClientTarget = null)"
    @confirm="rotateClient"
  />
  <PopupFrame
    :model-value="Boolean(showCreate)"
    title="新建 API Key"
    :busy="creating"
    content-class="w-[calc(100vw-2rem)] max-w-md rounded-xl border border-rx-border bg-rx-panel shadow-panel"
    @update:model-value="!$event && closeCreate()"
    ><template v-if="showCreate"
      ><div class="flex min-h-0 flex-col">
        <div class="flex shrink-0 items-center justify-between border-b border-rx-border px-5 py-4">
          <h3 class="text-base font-semibold text-rx-text">新建 API Key</h3>
          <button
            type="button"
            class="p-1 rounded-md text-rx-text-tertiary hover:bg-rx-panel-elevated"
            aria-label="关闭"
            @click="closeCreate"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="min-h-0 flex-auto space-y-4 overflow-y-auto px-5 py-4">
          <div
            v-if="createError"
            class="p-3 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20 text-sm"
          >
            {{ createError }}
          </div>

          <!-- 生成成功：展示明文 -->
          <div v-if="createdKey" class="space-y-3">
            <div
              class="p-3 rounded-lg bg-rx-success/10 border border-rx-success/20 text-sm text-rx-text"
            >
              已创建 API Key，明文已加密存档——丢失时可随时在列表
              <span class="font-semibold">「查看 Key」</span>中回显，请先复制保存。
            </div>
            <div>
              <label for="apikeymanagement-field-1" class="block text-sm text-rx-muted mb-1"
                >API Key（明文）</label
              >
              <div class="flex items-center gap-2">
                <code
                  class="flex-1 px-3 py-2 bg-rx-bg border border-rx-border rounded-lg text-xs font-mono break-all"
                  >{{
                    createdKey.api_key
                  }}</code
                >
                <button
                  id="apikeymanagement-field-1"
                  type="button"
                  class="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rx-primary hover:bg-rx-primary-hover text-rx-on-primary text-sm transition-colors"
                  @click="copyKey"
                >
                  <Copy v-if="!copied" class="w-4 h-4" />
                  <Check v-else class="w-4 h-4" />
                  {{ copied ? "已复制" : "复制" }}
                </button>
              </div>
            </div>
            <div class="text-sm text-rx-muted">
              客户端名称：<span class="text-rx-text">{{ createdKey.client_name }}</span>
            </div>
            <div class="flex justify-end gap-3">
              <button
                type="button"
                class="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-rx-primary/40 text-rx-primary hover:bg-rx-primary/10 transition-colors"
                @click="
                  openMcpModal({ apiKey: createdKey.api_key, clientName: createdKey.client_name })
                "
              >
                <Braces class="w-4 h-4" />
                生成 MCP 配置
              </button>
              <button
                type="button"
                class="px-4 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
                @click="closeCreate"
              >
                完成
              </button>
            </div>
          </div>

          <!-- 输入名称 -->
          <template v-else>
            <div>
              <label for="apikeymanagement-field-2" class="block text-sm text-rx-muted mb-1"
                >客户端名称</label
              >
              <input
                id="apikeymanagement-field-2"
                v-model="clientName"
                class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary"
                placeholder="例如 claude-code / blog-mcp"
                @keyup.enter="submitCreate"
              >
              <p class="mt-1 text-xs text-rx-muted">Key 绑定当前账号，审计保留用户与客户端身份。</p>
            </div>
            <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
              <label class="flex min-w-0 flex-col gap-2 text-xs md:col-span-2"
                >授权资源<select
                  v-model="grantResource"
                  class="w-full rounded-lg border border-rx-border bg-rx-bg px-3 py-2.5 text-rx-text"
                  @change="grantScopes = []"
                >
                  <option v-for="r in resources" :key="r.resource" :value="r.resource">
                    {{ r.name }} · {{ r.resource }}
                  </option>
                </select></label
              >
              <label class="flex min-w-0 flex-col gap-2 text-xs"
                >target<input
                  v-model="grantTarget"
                  class="w-full rounded-lg border border-rx-border bg-rx-bg px-3 py-2.5 text-rx-text"
                  placeholder="缺省留空；照片填 photo"
                ></label
              >
              <label class="flex min-w-0 flex-col gap-2 text-xs"
                >有效天数<input
                  v-model.number="validDays"
                  type="number"
                  min="1"
                  max="365"
                  class="w-full rounded-lg border border-rx-border bg-rx-bg px-3 py-2.5 text-rx-text"
                ></label
              >
              <fieldset class="flex flex-wrap gap-3 md:col-span-2">
                <legend class="text-xs text-rx-muted mb-2">最小权限</legend>
                <label
                  v-for="scope in availableScopes"
                  :key="scope"
                  class="flex flex-row items-center gap-2 text-xs"
                  ><input v-model="grantScopes" type="checkbox" :value="scope" class="w-auto">
                  {{ scope }}</label
                >
              </fieldset>
            </div>
            <div class="flex justify-end gap-3">
              <button
                type="button"
                class="px-4 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
                @click="closeCreate"
              >
                取消
              </button>
              <button
                type="button"
                class="px-4 py-2 rounded-lg bg-rx-primary hover:bg-rx-primary-hover text-rx-on-primary transition-colors disabled:opacity-50"
                :disabled="creating || !clientName.trim()"
                @click="submitCreate"
              >
                {{ creating ? "生成中..." : "生成" }}
              </button>
            </div>
          </template>
        </div>
      </div></template
    ></PopupFrame
  >
</template>
