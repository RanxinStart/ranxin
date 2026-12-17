<script setup lang="ts">
import { AppWindow, Folder, GitBranch, Network, Server, Star } from "@lucide/vue";
import { computed } from "vue";
import type { MapNode } from "@/types/map";

const props = defineProps<{ nodes: MapNode[]; stars: string[]; grid: boolean; current: string }>();
defineEmits<{ toggle: [dir: string] }>();
const list = computed(() =>
  props.nodes.map((n) => ({
    ...n,
    links: [
      ...(n.dir !== "." && n.state !== "discovered"
        ? [{ label: "管理", path: "/registry", icon: AppWindow }]
        : []),
      { label: "地图", path: "/map", icon: Network },
      ...(n.state !== "archived" && n.dir !== "."
        ? [{ label: "服务", path: "/services", icon: Server }]
        : []),
      { label: n.changes ? n.changes + " 变更" : "历史", path: "/git", icon: GitBranch },
    ],
  })),
);
</script>
<template>
  <div
    class="@container/directory"
    :class="
      grid
        ? 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))]'
        : 'divide-y divide-line'
    "
  >
    <article
      v-for="n in list"
      :key="n.dir"
      class="flex min-w-0 flex-col hover:bg-accent-soft/40"
      :class="[
        grid
          ? 'gap-2 border-r border-b border-line p-3'
          : 'gap-x-3 gap-y-1 px-3 py-2 @min-[660px]/directory:flex-row @min-[660px]/directory:items-center',
        current === n.dir ? 'bg-accent-soft ring-1 ring-inset ring-accent/40' : '',
      ]"
    >
      <div class="flex min-w-0 flex-1 items-center gap-2">
        <Folder :size="grid ? 24 : 19" class="shrink-0 fill-accent-soft text-accent" />
        <RouterLink
          :to="{ path: '/map', query: { project: n.dir } }"
          class="min-w-0 flex-1 hover:text-accent"
        >
          <strong class="block truncate text-[13px] font-semibold" :title="n.name">{{
            n.name
          }}</strong>
          <code class="block truncate text-[11px] text-ink-soft" :title="n.dir">{{ n.dir }}</code>
        </RouterLink>
        <button
          type="button"
          :aria-label="'收藏 ' + n.name"
          :aria-pressed="stars.includes(n.dir)"
          class="grid size-7 shrink-0 place-items-center rounded-md hover:bg-paper"
          @click="$emit('toggle', n.dir)"
        >
          <Star
            :size="15"
            :class="stars.includes(n.dir) ? 'fill-amber-400 text-amber-600' : 'text-ink-soft'"
          />
        </button>
      </div>
      <p
        v-if="grid"
        class="line-clamp-2 min-h-9 break-all text-xs leading-[18px] text-ink-soft"
        :title="n.metadata?.description"
      >
        {{ n.metadata?.description || n.category }}
      </p>
      <div
        class="flex min-w-0 items-center gap-2 text-xs text-ink-soft"
        :class="{ '@min-[660px]/directory:w-[22%]': !grid }"
      >
        <span class="font-mono" :class="{ 'text-ochre': !n.priority }">P{{ n.priority }}</span>
        <span
          v-if="n.state === 'paused' || n.state === 'archived' || n.state === 'discovered'"
          class="shrink-0 text-ochre"
          >{{
            n.state === "paused" ? "已暂停" : n.state === "archived" ? "已归档" : "未登记"
          }}</span
        >
        <span class="truncate" :title="n.stack.join(' · ')">{{
          n.stack.join(" · ") || n.category
        }}</span>
      </div>
      <nav
        class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
        :class="{ '@min-[660px]/directory:w-60 @min-[660px]/directory:justify-end': !grid }"
        :aria-label="n.name + '快捷入口'"
      >
        <RouterLink
          v-for="a in n.links"
          :key="a.path"
          :to="{ path: a.path, query: { project: n.dir } }"
          class="flex min-h-7 items-center gap-1 rounded-md px-0.5 hover:text-accent"
          :class="a.path === '/git' && n.changes ? 'text-accent' : 'text-ink-soft'"
        >
          <component :is="a.icon" :size="14" />{{ a.label }}
        </RouterLink>
      </nav>
    </article>
    <p v-if="!list.length" class="col-span-full p-8 text-center text-sm text-ink-soft">
      没有匹配目录
    </p>
  </div>
</template>
