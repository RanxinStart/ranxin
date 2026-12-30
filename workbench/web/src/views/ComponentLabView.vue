<script setup lang="ts">
import usage from "virtual:component-usage";
import { Box, Check, Code2, Copy, Link2, Search } from "@lucide/vue";
import { computed, ref } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import { findApp } from "@/components/desktop/desktopApps";
import ButtonDragAdjustExample from "@/components/lab/ButtonDragAdjustExample.vue";
import ComponentUsageGraph from "@/components/lab/ComponentUsageGraph.vue";
import ContextMenuExample from "@/components/lab/ContextMenuExample.vue";
import NodeLinkTreeExample from "@/components/lab/NodeLinkTreeExample.vue";
import { useDesktopClipboard } from "@/composables/useDesktopClipboard";
import { componentName, reverseUsage } from "@/lib/componentUsage";

const standard = {
  "components/ui/NodeLinkCanvas.vue": {
    label: "节点图 · NodeLink",
    description:
      "共享画布、拖拽、缩放和定位边界。同一归属的非目录末级节点：单个独立，2–3 个共用外框纵排，4 个起近方形网格。布局复用 nodeLinkLeafGrid，不混合不同父级或目录节点。",
  },
  "components/ui/NodeLinkGroup.vue": {
    label: "节点分组外框",
    description:
      "同一父级或关系归属的多个末级节点使用公共外框。2–3 个纵排，4 个起近方形；内部节点仍独立交互。",
  },
  "components/ui/NodeLinkCard.vue": {
    label: "节点卡片",
    description: "统一节点边框、状态、位置和动效，内容由业务提供。",
  },
  "components/base/AppContextMenu.vue": {
    label: "对象右键菜单",
    description: "共享的定位、键盘、禁用项与分隔线，操作本身仍由业务提供。",
  },
  "components/ui/ButtonDragAdjust.vue": {
    label: "按钮拖动调整组件",
    description:
      "工具栏按钮平时不占滑轨空间，横拖时原位展开，松手后提交。档位、默认值、禁用和标记外观由调用方提供。",
  },
  "components/base/AppButton.vue": {
    label: "应用按钮",
    description: "标准按钮尺寸、主次操作、禁用与忙碌状态。",
  },
  "components/desktop/AppWorkspace.vue": {
    label: "应用工作区",
    description: "工具栏、内容区、状态栏和容器响应式布局。",
  },
} as const;
const metadata = (path: string) => standard[path as keyof typeof standard];
const all = usage.files.filter((path) => path.startsWith("components/") && path.endsWith(".vue"));
const search = ref("");
const selected = ref(
  all.includes("components/ui/NodeLinkCanvas.vue")
    ? "components/ui/NodeLinkCanvas.vue"
    : (all[0] ?? ""),
);
const inspected = ref(selected.value);
const depth = ref(3);
const mode = ref<"usage" | "example">("usage");
const narrowDetail = ref(true);
const standardOnly = ref(false);
const { copy, copied } = useDesktopClipboard();
const catalog = computed(() =>
  all
    .filter((path) => {
      const terms = [path, metadata(path)?.label, metadata(path)?.description]
        .join(" ")
        .toLowerCase();
      return (
        (!standardOnly.value || metadata(path)) && terms.includes(search.value.trim().toLowerCase())
      );
    })
    .sort(
      (a, b) => Number(Boolean(metadata(b))) - Number(Boolean(metadata(a))) || a.localeCompare(b),
    ),
);
const trace = computed(() => reverseUsage(usage, selected.value));
const label = computed(() => metadata(selected.value)?.label ?? componentName(selected.value));
const routeLabels = computed(() => {
  const map: Record<string, string> = {};
  for (const route of usage.routes ?? []) {
    const name =
      findApp(route.path)?.label ??
      (route.path === "/"
        ? "工作台桌面"
        : route.path === "/projects/:id"
          ? "创作项目"
          : route.path);
    map[route.file] = map[route.file] ? `${map[route.file]} / ${name}` : name;
  }
  return map;
});
function choose(path: string) {
  selected.value = path;
  inspected.value = path;
  narrowDetail.value = true;
  mode.value = "usage";
}
function selectGraph(path: string) {
  inspected.value = path;
}
function copyPath() {
  void copy(`workbench/web/src/${inspected.value}`);
}
</script>

<template>
  <AppWorkspace label="组件实验室" :scroll="false">
    <div class="flex h-full min-h-0 min-w-0">
      <aside
        class="h-full min-w-0 shrink-0 flex-col border-r border-line bg-paper/60 @min-[740px]/app:w-[248px]"
        :class="narrowDetail ? 'hidden @min-[740px]/app:flex' : 'flex w-full'"
      >
        <header class="border-b border-line px-3 py-3">
          <h2 class="flex items-center gap-2 text-sm font-semibold">
            <Box :size="17" class="text-accent" />组件实验室
          </h2>
          <p class="mt-1 text-xs text-ink-soft">
            {{ all.length }} 个源码组件 · {{ Object.keys(standard).length }} 个标准入口
          </p>
          <label
            class="mt-3 flex items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 focus-within:border-accent"
          >
            <Search :size="15" class="text-ink-soft" /><input
              v-model="search"
              aria-label="搜索组件"
              placeholder="名称、路径或用途…"
              class="w-full min-w-0 bg-transparent text-xs outline-none"
            >
          </label>
          <div class="mt-2 flex gap-1">
            <AppButton
              :variant="!standardOnly ? 'primary' : 'ghost'"
              size="sm"
              @click="standardOnly = false"
              >全部</AppButton
            >
            <AppButton
              :variant="standardOnly ? 'primary' : 'ghost'"
              size="sm"
              @click="standardOnly = true"
              >标准组件</AppButton
            >
          </div>
        </header>
        <nav aria-label="组件目录" class="min-h-0 flex-1 overflow-y-auto p-2">
          <button
            v-for="path in catalog"
            :key="path"
            type="button"
            :title="path"
            class="mb-0.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-accent-soft/45"
            :class="selected === path ? 'bg-accent-soft text-accent' : 'text-ink'"
            @click="choose(path)"
          >
            <Box v-if="metadata(path)" :size="15" class="shrink-0" /><Code2
              v-else
              :size="15"
              class="shrink-0 text-ink-soft"
            />
            <span class="min-w-0 flex-1"
              ><strong class="block truncate text-xs font-medium">{{
                metadata(path)?.label ?? componentName(path)
              }}</strong><span class="block truncate text-[10px] text-ink-soft">{{
                path.replace("components/", "")
              }}</span></span
            >
          </button>
          <p v-if="!catalog.length" class="p-3 text-xs text-ink-soft">没有符合条件的组件。</p>
        </nav>
      </aside>
      <section
        v-if="selected"
        class="min-w-0 flex-1 flex-col"
        :class="narrowDetail ? 'flex' : 'hidden @min-[740px]/app:flex'"
      >
        <header class="shrink-0 border-b border-line px-3 py-2.5 @min-[740px]/app:px-4">
          <div class="flex items-center gap-2">
            <AppButton
              class="@min-[740px]/app:hidden"
              variant="ghost"
              size="sm"
              @click="narrowDetail = false"
              >组件目录</AppButton
            >
            <h2 class="min-w-0 flex-1 truncate text-sm font-semibold">{{ label }}</h2>
            <span
              class="rounded-md bg-accent-soft px-1.5 py-1 text-[10px] font-medium text-accent"
              >{{
                metadata(selected) ? "标准" : "源码"
              }}</span
            >
          </div>
          <p class="mt-1 break-all text-[10px] text-ink-soft">{{ selected }}</p>
          <p v-if="metadata(selected)" class="mt-1 text-xs text-ink-soft">
            {{ metadata(selected)?.description }}
          </p>
          <div class="mt-2 flex flex-wrap items-center gap-1.5">
            <AppButton
              size="sm"
              :variant="mode === 'usage' ? 'primary' : 'ghost'"
              @click="mode = 'usage'"
              ><Link2 :size="14" />引用关系</AppButton
            >
            <AppButton
              v-if="metadata(selected)"
              size="sm"
              :variant="mode === 'example' ? 'primary' : 'ghost'"
              @click="mode = 'example'"
              >标准示例</AppButton
            >
            <span class="ml-auto text-[11px] text-ink-soft"
              >{{ trace.direct.length }} 直接 · {{ trace.count - trace.direct.length }} 间接 ·
              {{ trace.views.length }} 应用页面</span
            >
          </div>
        </header>
        <template v-if="mode === 'usage'">
          <div
            class="flex min-w-0 shrink-0 flex-wrap items-center gap-1 border-b border-line bg-paper/60 px-3 py-1.5"
          >
            <span class="mr-1 text-xs text-ink-soft">追踪深度</span>
            <AppButton
              v-for="n in [1, 2, 3, 5, 999]"
              :key="n"
              size="sm"
              :variant="depth === n ? 'primary' : 'ghost'"
              @click="depth = n"
              >{{
                n === 999 ? "全部" : `${n} 层`
              }}</AppButton
            >
            <span v-if="!trace.count" class="ml-auto text-xs text-ink-soft">未发现静态引用</span>
          </div>
          <div class="relative min-h-0 min-w-0 flex flex-1">
            <ComponentUsageGraph
              :index="usage"
              :root="selected"
              :depth="depth"
              :labels="routeLabels"
              label="组件反引用图"
              @select="selectGraph"
            />
          </div>
          <footer
            class="flex shrink-0 flex-wrap items-center gap-2 border-t border-line bg-paper/70 px-3 py-1.5 text-xs"
          >
            <span class="min-w-0 flex-1 truncate text-ink-soft" :title="inspected">{{
              inspected
            }}</span>
            <AppButton size="sm" variant="ghost" @click="copyPath"
              ><Check v-if="copied" :size="14" /><Copy v-else :size="14" />{{
                copied ? "已复制" : "复制路径"
              }}</AppButton
            >
            <AppButton
              v-if="inspected !== selected && all.includes(inspected)"
              variant="secondary"
              size="sm"
              @click="choose(inspected)"
              >查看其引用</AppButton
            >
          </footer>
        </template>
        <div v-else class="flex min-h-0 min-w-0 flex-1 flex-col bg-paper/40">
          <p class="shrink-0 border-b border-line px-3 py-2 text-xs text-ink-soft">
            交互标准示例 · 示例数据不计入真实引用索引
          </p>
          <NodeLinkTreeExample v-if="selected.includes('NodeLink')" />
          <ContextMenuExample v-else-if="selected.endsWith('AppContextMenu.vue')" />
          <ButtonDragAdjustExample v-else-if="selected.endsWith('ButtonDragAdjust.vue')" />
          <div
            v-else-if="selected.endsWith('AppButton.vue')"
            class="flex flex-wrap items-center gap-3 p-5"
          >
            <AppButton variant="primary">主要操作</AppButton
            ><AppButton variant="secondary">次要操作</AppButton
            ><AppButton variant="ghost">轻量操作</AppButton
            ><AppButton variant="danger">危险操作</AppButton><AppButton disabled>不可用</AppButton
            ><AppButton busy>处理中</AppButton><AppButton size="sm">小按钮</AppButton>
          </div>
          <div v-else class="min-h-0 flex-1 p-4">
            <div class="h-full overflow-hidden rounded-xl border border-line">
              <AppWorkspace label="标准布局"
                ><template #toolbar>工具栏 · 操作、筛选</template>
                <div class="p-6 text-sm text-ink-soft">内容区 · 按窗口尺寸自适应</div>
                <template #status>状态栏 · 反馈与统计</template></AppWorkspace
              >
            </div>
          </div>
        </div>
      </section>
    </div>
    <template #status
      ><span>自动生成 · 基于当前前端源码的静态 import/export</span
      ><span title="不能解析的动态导入不推断目标"
        >{{ usage.unresolvedDynamicImports }} 处非字面量动态导入</span
      ></template
    >
  </AppWorkspace>
</template>
