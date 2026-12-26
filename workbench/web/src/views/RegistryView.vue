<script setup lang="ts">
import { ArrowUpRight, Folder } from "@lucide/vue";
import type { Entry } from "@shared/registry";
import { computed } from "vue";
import CopyInstruction from "@/components/project/CopyInstruction.vue";
import { managementRequest } from "@/components/services/api";
import { projectInstruction } from "@/lib/projectInstructions";
import { renderPrompt } from "@/lib/promptTemplates";
import type { MapNode } from "@/types/map";

const props = defineProps<{
  entry?: Entry;
  node?: MapNode;
  candidate: boolean;
  dir: string;
  repositoryRoot: string;
}>();
const states = { active: "维护中", paused: "已暂停", archived: "已归档" };
const links = { map: "地图", git: "变更", jobs: "任务", services: "服务" };
const attributes = computed(() =>
  props.entry
    ? {
        分类: props.entry.category,
        状态: states[props.entry.state],
        优先级: "P" + props.entry.priority,
        主域名: props.entry.domain || "未设置",
        部署标记: props.entry.deployable ? "支持部署" : "未开启",
      }
    : {},
);
const prompt = computed(() =>
  props.entry
    ? {
        edit: projectInstruction("edit", props.entry, props.repositoryRoot),
        state: projectInstruction("state", props.entry, props.repositoryRoot),
        todo: projectInstruction("todo", props.entry, props.repositoryRoot),
        start: projectInstruction("start", props.entry, props.repositoryRoot),
      }
    : undefined,
);
const register = computed(() =>
  managementRequest(
    renderPrompt("project-register", { 项目目录: JSON.stringify(props.dir) }),
    props.repositoryRoot,
  ),
);
</script>
<template>
  <article v-if="entry && prompt" data-project-inspector="registered">
    <header class="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
      <Folder :size="22" class="shrink-0 fill-accent-soft text-accent" />
      <div class="min-w-0 flex-[1_1_10rem]">
        <h2 class="break-all text-sm font-semibold">{{ entry.name }}</h2>
        <code class="block break-all text-xs text-ink-soft">{{ entry.dir }}</code>
      </div>
      <nav class="flex flex-wrap gap-1" aria-label="项目关联应用">
        <RouterLink
          v-for="(label, path) in links"
          :key="path"
          class="flex items-center gap-1 rounded-md px-1.5 py-1.5 text-xs text-accent hover:bg-accent-soft"
          :to="{ path: '/' + path, query: { project: entry.dir } }"
        >
          {{ label }}<ArrowUpRight :size="12" />
        </RouterLink>
      </nav>
    </header>
    <dl
      class="grid grid-cols-1 gap-x-6 gap-y-2 border-b border-line px-4 py-3 @min-[1150px]/app:grid-cols-2"
    >
      <div v-for="(v, k) in attributes" :key="k" class="flex items-baseline gap-3">
        <dt class="w-14 shrink-0 text-xs text-ink-soft">{{ k }}</dt>
        <dd class="break-all">{{ v }}</dd>
      </div>
      <div class="col-span-full flex items-baseline gap-3">
        <dt class="w-14 shrink-0 text-xs text-ink-soft">项目介绍</dt>
        <dd class="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">
          {{ entry.description || "暂无介绍" }}
        </dd>
      </div>
    </dl>
    <section class="border-b border-line px-4 py-3">
      <h3 class="mb-2 font-semibold">待办 · {{ entry.todos.length }}</h3>
      <ul class="list-disc space-y-1 pl-4 marker:text-accent">
        <li v-for="(item, index) in entry.todos" :key="item + index" class="break-all">
          {{ item }}
        </li>
      </ul>
      <p v-if="!entry.todos.length" class="text-xs text-ink-soft">暂无待办</p>
    </section>
    <section class="px-4 py-3">
      <h3 class="font-semibold">复制 AI 指令</h3>
      <p class="my-2 text-xs leading-5 text-ink-soft">
        此处只读。复制后请粘贴到 AI 对话中，工作台不会发送消息或修改文件。
      </p>
      <div class="flex flex-wrap gap-2">
        <CopyInstruction
          v-if="entry.state !== 'archived'"
          label="在此项目开始工作"
          :instruction="prompt.start"
          :include-desktop-endpoint="false"
        />
        <CopyInstruction label="编辑资料" :instruction="prompt.edit" />
        <CopyInstruction label="更新待办" :instruction="prompt.todo" />
        <CopyInstruction
          :label="entry.state === 'archived' ? '恢复项目' : '归档项目'"
          :instruction="prompt.state"
        />
      </div>
    </section>
  </article>
  <article v-else class="space-y-3 p-4" data-project-inspector="unregistered">
    <header class="flex flex-wrap items-center gap-2">
      <Folder :size="22" class="shrink-0 text-accent" />
      <h2 class="font-semibold">{{ node?.name || dir }}</h2>
      <code class="w-full break-all text-xs text-ink-soft">{{ dir }}</code>
    </header>
    <p class="text-xs text-ink-soft">此目录未登记或已移出清单，可在项目总览继续查看其他项目。</p>
    <CopyInstruction v-if="candidate" label="复制登记指令" :instruction="register" />
    <RouterLink
      v-if="node"
      :to="{ path: '/map', query: { project: dir } }"
      class="inline-flex text-accent"
      >查看地图 ↗</RouterLink
    >
  </article>
</template>
