<script setup lang="ts">
import type { History } from "@/apiWorkspace";
import type { MapNode } from "@/types/map";

defineProps<{
  nodes: MapNode[];
  total: number;
  error: string;
  log?: History;
  pending: { dir: string; name: string; item: string; index: number }[];
}>();
</script>
<template>
  <div>
    <RouterLink to="/git" class="block border-b border-line px-4 py-3 hover:bg-accent-soft">
      <span class="flex items-center justify-between gap-2 font-medium"
        >本地文件变更<strong class="text-accent">{{ total }}</strong></span
      >
      <span class="my-2 flex h-1 gap-px overflow-hidden rounded bg-line">
        <span
          v-for="(n, i) in nodes.filter((n) => n.changes)"
          :key="n.dir"
          :title="n.name + ' · ' + n.changes"
          :style="{
            flex: n.changes,
            background: ['#548aff', '#3cb2a5', '#e9a23b', '#9e8adb'][i % 4],
          }"
        />
      </span>
      <span class="flex justify-between gap-1 text-xs text-ink-soft"
        >{{ nodes.filter((n) => n.changes).length }} 个目录有改动<span class="text-accent"
          >查看明细</span
        ></span
      >
    </RouterLink>
    <section class="border-b border-line px-4 py-3">
      <h2 class="mb-1 flex items-center justify-between gap-1 font-semibold">
        项目待办 · {{ pending.length }}
        <RouterLink
          class="text-xs font-normal text-accent hover:underline"
          to="/overview?filter=todos"
          >查看全部</RouterLink
        >
      </h2>
      <p v-if="!pending.length" class="py-1 text-xs text-ink-soft">暂无待办</p>
      <RouterLink
        v-for="task in pending.slice(0, 5)"
        :key="task.dir + ':' + task.index"
        class="block py-1.5 hover:text-accent"
        :to="{ path: '/overview', query: { project: task.dir } }"
      >
        <small class="block truncate text-ink-soft">{{ task.name }}</small>
        <span class="line-clamp-2 break-all" :title="task.item">{{ task.item }}</span>
      </RouterLink>
    </section>
    <section class="px-4 py-3">
      <h2 class="mb-1 font-semibold">最近提交</h2>
      <p v-if="!log && !error" class="text-xs text-ink-soft">正在读取记录…</p>
      <p v-if="log && !log.commits.length" class="text-xs text-ink-soft">暂无提交</p>
      <RouterLink
        v-for="(c, i) in log?.commits.slice(0, 6)"
        :key="c.id"
        :to="{ path: '/git', query: { head: c.id, base: log?.commits[i + 1]?.id } }"
        class="block py-1.5 hover:text-accent"
      >
        <span class="line-clamp-2 break-all" :title="c.title">{{ c.title }}</span>
        <small class="font-mono text-ink-soft">{{ c.id.slice(0, 7) }} · {{ c.date }}</small>
      </RouterLink>
    </section>
  </div>
</template>
