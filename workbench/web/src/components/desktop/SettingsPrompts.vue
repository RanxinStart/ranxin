<script setup lang="ts">
import { ChevronLeft, Eye, Pencil, Plus, RotateCcw, Trash2 } from "@lucide/vue";
import AppButton from "@/components/base/AppButton.vue";
import { usePromptManager } from "@/composables/usePromptManager";
import { promptBusy, promptFailure, promptState } from "@/lib/promptTemplates";
import PromptTemplateList from "./PromptTemplateList.vue";
import PromptTemplatePreview from "./PromptTemplatePreview.vue";

const tabs = [
  { id: "edit", label: "编辑模板", icon: Pencil },
  { id: "preview", label: "预览效果", icon: Eye },
] as const;
const {
  enabled,
  collection,
  search,
  filter,
  activeTab,
  showList,
  selected,
  title,
  category,
  body,
  deleting,
  feedback,
  selectedBuiltin,
  personal,
  isNew,
  dirty,
  rows,
  variables,
  groupedRows,
  valid,
  choose,
  add,
  discard,
  resetDefault,
  save,
  remove,
  reload,
} = usePromptManager();
function variableToken(name: string) {
  return `{{${name}}}`;
}
</script>

<template>
  <section
    class="@container/prompts flex h-full min-h-0 min-w-0 flex-col bg-surface"
    data-settings-prompts
  >
    <header
      class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-paper/45 px-4 py-3"
    >
      <div class="min-w-0">
        <h2 class="text-lg font-semibold tracking-tight">提示词管理</h2>
        <p class="mt-0.5 text-xs text-ink-soft">管理复制给 AI 的文本模板，不执行任务。</p>
      </div>
      <AppButton
        size="sm"
        variant="primary"
        :disabled="dirty || !promptState || promptBusy"
        @click="add"
        ><Plus :size="14" />新增</AppButton
      >
    </header>
    <div
      v-if="!enabled || (enabled && !promptState)"
      role="status"
      class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-paper px-4 py-2 text-xs text-ink-soft"
    >
      <span>{{
        !enabled
          ? "当前仅展示内置模板，日常桌面版可编辑。"
          : promptBusy
            ? "正在读取提示词…"
            : "无法读取个人配置，仍可复制内置默认模板。"
      }}</span>
      <AppButton v-if="enabled" size="sm" :disabled="promptBusy" @click="reload"
        >重新读取</AppButton
      >
    </div>
    <div class="flex min-h-0 min-w-0 flex-1">
      <PromptTemplateList
        v-model:search="search"
        v-model:filter="filter"
        v-model:show-list="showList"
        :grouped-rows="groupedRows"
        :count="rows.length"
        :selected="selected"
        :dirty="dirty"
        :prompt-busy="promptBusy"
        @choose="choose"
      />

      <article
        class="min-h-0 min-w-0 flex-1 flex-col bg-surface @min-[485px]/prompts:flex"
        :class="showList ? 'hidden' : 'flex'"
      >
        <div class="shrink-0 border-b border-line px-4 pt-3">
          <AppButton
            size="sm"
            variant="ghost"
            class="mb-1 @min-[485px]/prompts:hidden"
            @click="showList = true"
            ><ChevronLeft :size="14" />模板列表</AppButton
          >
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <h3 class="break-words text-[15px] font-semibold leading-6">
                {{ title || (isNew ? "新增个人模板" : "提示词") }}
              </h3>
              <p class="text-[11px] text-ink-soft">
                {{
                  selectedBuiltin
                    ? `${selectedBuiltin.group} · 内置模板`
                    : `${category || "个人"} · 个人模板`
                }}
              </p>
            </div>
            <span
              v-if="dirty"
              class="shrink-0 rounded-md bg-ochre/10 px-2 py-1 text-[11px] text-ochre"
              >未保存</span
            >
            <span
              v-else-if="selectedBuiltin && collection.overrides[selectedBuiltin.id]"
              class="shrink-0 rounded-md bg-accent-soft px-2 py-1 text-[11px] text-accent"
              >已自定义</span
            >
          </div>
          <fieldset class="mt-2 flex gap-4" aria-label="模板工作区">
            <button
              v-for="tab in tabs"
              :key="tab.id"
              type="button"
              :aria-pressed="activeTab === tab.id"
              class="flex items-center gap-1 border-b-2 px-1 py-2 text-xs font-medium"
              :class="
                activeTab === tab.id
                  ? 'border-accent text-accent'
                  : 'border-transparent text-ink-soft hover:text-ink'
              "
              @click="activeTab = tab.id"
            >
              <component :is="tab.icon" :size="14" />{{ tab.label }}
            </button>
          </fieldset>
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
          <div v-show="activeTab === 'edit'" class="flex min-h-full min-w-0 flex-col gap-3">
            <div v-if="!selectedBuiltin" class="grid gap-2 @min-[650px]/prompts:grid-cols-2">
              <label class="min-w-0 text-xs font-medium"
                >名称<input
                  v-model="title"
                  aria-label="模板名称"
                  :disabled="promptBusy"
                  class="field mt-1"
                  placeholder="模板名称"
                  maxlength="100"
                ></label
              >
              <label class="min-w-0 text-xs font-medium"
                >分类<input
                  v-model="category"
                  aria-label="模板分类"
                  :disabled="promptBusy"
                  class="field mt-1"
                  placeholder="例如：开发、写作"
                  maxlength="40"
                ></label
              >
            </div>
            <p v-if="selectedBuiltin" class="text-xs leading-5 text-ink-soft">
              保存后，对应的工作台复制入口会立即使用这个模板。
            </p>
            <label class="flex min-h-40 flex-1 flex-col gap-1.5 text-xs font-medium">
              <span class="flex items-center justify-between gap-2"
                >模板内容<span class="text-[11px] font-normal text-ink-soft"
                  >{{ body.length }}
                  / 8000</span
                ></span
              >
              <textarea
                v-model="body"
                class="field min-h-36 flex-1 resize-y font-normal leading-6"
                aria-label="模板内容"
                rows="7"
                :readonly="!enabled || !promptState || promptBusy"
                maxlength="8000"
                placeholder="输入提示词正文…"
              />
            </label>
            <div v-if="variables.length" class="space-y-1.5 rounded-lg bg-paper px-3 py-2.5">
              <p class="text-[11px] font-medium text-ink-soft">
                {{ selectedBuiltin ? "必需变量 · 不可删除或改名" : "模板变量 · 复制前填写" }}
              </p>
              <div class="flex flex-wrap gap-1.5">
                <code
                  v-for="name in variables"
                  :key="name"
                  class="max-w-full break-all rounded border border-line bg-surface px-1.5 py-0.5 text-[11px] text-accent"
                  >{{
                    variableToken(name)
                  }}</code
                >
              </div>
            </div>
            <p v-if="selectedBuiltin && !valid" class="text-xs text-ochre" role="alert">
              内容不能为空，必须保留全部指定变量，不能添加未知变量。
            </p>
            <p v-else-if="!selectedBuiltin && dirty && !valid" class="text-xs text-ochre">
              请填写名称和有效的模板内容。
            </p>
          </div>
          <PromptTemplatePreview
            v-show="activeTab === 'preview'"
            :key="selected"
            :body="body"
            :definition="selectedBuiltin"
            :variables="variables"
            :valid="valid"
          />
        </div>
        <footer class="shrink-0 space-y-2 border-t border-line bg-paper/45 px-3 py-2.5">
          <p v-if="feedback" role="status" class="text-xs text-accent">{{ feedback }}</p>
          <p v-if="promptFailure && enabled" role="alert" class="text-xs text-ochre">
            {{ promptFailure }}
            <AppButton size="sm" :disabled="dirty || promptBusy" @click="reload"
              >重新读取</AppButton
            >
          </p>
          <div class="flex flex-wrap items-center gap-1.5">
            <template v-if="deleting">
              <span class="min-w-0 flex-1 text-xs text-danger">删除该个人模板？</span>
              <AppButton size="sm" variant="ghost" @click="deleting = false">取消</AppButton>
              <AppButton size="sm" variant="danger" :disabled="promptBusy" @click="remove"
                >确认删除</AppButton
              >
            </template>
            <template v-else>
              <AppButton
                v-if="selectedBuiltin && promptState"
                size="sm"
                variant="ghost"
                :disabled="promptBusy || body === selectedBuiltin.body"
                @click="resetDefault"
                ><RotateCcw :size="13" />恢复默认</AppButton
              >
              <AppButton
                v-if="personal && !dirty"
                size="sm"
                variant="ghost"
                :disabled="promptBusy"
                @click="deleting = true"
                ><Trash2 :size="13" />删除</AppButton
              >
              <span class="flex-1" />
              <AppButton v-if="dirty || isNew" size="sm" :disabled="promptBusy" @click="discard"
                >放弃修改</AppButton
              >
              <AppButton
                v-if="enabled"
                size="sm"
                variant="primary"
                :disabled="!valid || !dirty || !promptState || promptBusy"
                @click="save"
                >保存模板</AppButton
              >
            </template>
          </div>
        </footer>
      </article>
    </div>
  </section>
</template>
