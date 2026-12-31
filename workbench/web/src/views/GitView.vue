<script setup lang="ts">
import { GitCompare, RefreshCw } from "@lucide/vue";
import AppButton from "@/components/base/AppButton.vue";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import WorkspaceSectionNav from "@/components/desktop/WorkspaceSectionNav.vue";
import GitChangedFiles from "@/components/git/GitChangedFiles.vue";
import GitCurrentDiff from "@/components/git/GitCurrentDiff.vue";
import GitFileHistory from "@/components/git/GitFileHistory.vue";
import GitHistory from "@/components/git/GitHistory.vue";
import GitPushControls from "@/components/git/GitPushControls.vue";
import { useGitChanges } from "@/components/git/useGitChanges";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import { canonicalPath } from "../../../../scripts/layout.mjs";

const {
  route,
  section,
  compareOpen,
  loadedAt,
  delta,
  deltaError,
  projectError,
  projects,
  data,
  base,
  head,
  project,
  area,
  selection,
  error,
  loading,
  current,
  hasComparison,
  detailMode,
  sections,
  scope,
  revisions,
  openFromTree,
  closeDiff,
  changeSection,
  pickRevision,
  load,
  compare,
} = useGitChanges(canonicalPath);
</script>
<template>
  <AppWorkspace label="Git 变更" :scroll="false">
    <template #toolbar>
      <SearchSelect
        v-model="project"
        aria-label="按项目筛选"
        size="compact"
        split
        class="max-w-[min(38cqw,19rem)]"
        :options="[
          { value: '', label: '全仓库' },
          ...projects.map((p) => ({ value: p.dir, label: p.name })),
        ]"
        @change="compare(base, head, area)"
      />
      <div v-if="data && !loading && !current" class="@min-[760px]/app:hidden">
        <SearchSelect
          size="compact"
          :model-value="section"
          :options="sections"
          aria-label="变更视图"
          @change="changeSection"
        />
      </div>
      <SearchSelect
        v-if="data?.local"
        v-model="area"
        aria-label="本地变更范围"
        size="compact"
        split
        class="max-w-[min(46cqw,15rem)]"
        :options="[
          { value: 'all', label: '全部本地改动' },
          { value: 'index', label: '已暂存 · 相对 HEAD' },
          { value: 'worktree', label: '未暂存 · 相对暂存区' },
        ]"
        @change="compare('', '', area)"
      />
      <AppButton
        variant="secondary"
        class="shrink-0"
        :aria-expanded="compareOpen"
        @click="compareOpen = !compareOpen"
      >
        <GitCompare :size="14" />版本对比
      </AppButton>
      <AppButton variant="secondary" v-if="data && !data.local" @click="compare()">
        本地改动
      </AppButton>
      <AppButton variant="secondary" class="ml-auto shrink-0" :busy="loading" @click="load">
        <RefreshCw v-if="!loading" :size="14" />刷新
      </AppButton>
    </template>
    <div class="flex h-full min-h-0 min-w-0 flex-col">
      <div class="shrink-0 border-b border-line px-3 py-1.5">
        <GitPushControls :refreshed="loadedAt" />
      </div>
      <div
        v-if="compareOpen"
        class="flex shrink-0 items-center gap-2 border-b border-line px-3 py-1.5 text-xs"
      >
        <SearchSelect
          v-model="base"
          aria-label="比较起点"
          size="compact"
          class="min-w-0 flex-1"
          placeholder="起点分支或提交"
          :options="revisions"
        />
        <span class="text-ink-soft">→</span>
        <SearchSelect
          v-model="head"
          aria-label="比较终点"
          size="compact"
          class="min-w-0 flex-1"
          placeholder="终点 · HEAD"
          :options="revisions"
        />
        <AppButton
          variant="primary"
          size="sm"
          class="shrink-0"
          :disabled="!base"
          @click="compare(base, head)"
        >
          对比
        </AppButton>
      </div>
      <p
        v-if="projectError"
        role="alert"
        class="max-h-16 shrink-0 overflow-auto border-b border-line px-3 py-1 text-xs text-ochre"
      >
        项目列表暂不可用 · {{ projectError }}
      </p>
      <p v-if="loading" role="status" class="m-auto text-sm text-ink-soft">正在读取变更…</p>
      <p
        v-else-if="error"
        role="alert"
        class="m-auto overflow-auto break-all p-4 text-sm text-ochre"
      >
        {{ error }}
      </p>
      <div v-else-if="data" class="flex min-h-0 min-w-0 flex-1">
        <WorkspaceSectionNav
          v-show="!current"
          label="Git 视图"
          :active="section"
          :items="sections"
          @change="changeSection"
        />
        <GitChangedFiles
          v-show="section === 'files' && !current"
          :changes="data.files"
          :project="selection.project ?? ''"
          :local="data.local"
          :range-label="scope"
          @open="openFromTree"
        />
        <GitCurrentDiff
          v-if="current && detailMode === 'diff'"
          :change="current"
          :selection="selection"
          @close="closeDiff"
        />
        <GitFileHistory
          v-else-if="current"
          :key="current.path"
          :change="current"
          :selection="selection"
          :ref-name="selection.base ? data.revisions.at(-1) || 'HEAD' : 'HEAD'"
          :tracked-path="(!selection.base && current.oldPath) || current.path"
          :has-comparison="hasComparison"
          @close="closeDiff"
        />
        <GitHistory
          v-if="section === 'history'"
          :data="data"
          :project="selection.project ?? ''"
          @pick="pickRevision"
        />
        <section
          v-if="section === 'architecture'"
          aria-label="架构变化"
          class="min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain p-4"
        >
          <p v-if="deltaError" role="alert" class="break-all text-sm text-ochre">
            架构对比不可用 · {{ deltaError }}
          </p>
          <template v-else-if="delta">
            <h2 class="font-semibold">
              仓库架构变化 · 新增 {{ delta.added.length }} · 移除 {{ delta.removed.length }}
            </h2>
            <p
              v-if="!delta.added.length && !delta.removed.length"
              class="py-3 text-sm text-ink-soft"
            >
              当前版本范围没有架构变化。
            </p>
            <p
              v-for="row in delta.added"
              :key="'+' + row"
              class="mt-2 break-all font-mono text-xs text-emerald-600"
            >
              + {{ row }}
            </p>
            <p
              v-for="row in delta.removed"
              :key="'-' + row"
              class="mt-2 break-all font-mono text-xs text-red-500"
            >
              − {{ row }}
            </p>
            <p v-for="row in delta.limits" :key="row" class="mt-2 text-xs text-ink-soft">
              {{ row }}
            </p>
          </template>
          <p v-else role="status" class="text-sm text-ink-soft">正在读取架构变化…</p>
        </section>
      </div>
    </div>
    <template #status>
      <span class="truncate">Git · {{ loading ? "同步中" : loadedAt || "未同步" }}</span>
      <RouterLink
        class="ml-auto text-accent"
        :to="{ path: '/jobs', query: { project: selection.project || undefined } }"
        >工程检查 ↗</RouterLink
      >
      <RouterLink class="text-accent" :to="{ path: '/map', query: { ...route.query } }"
        >在地图中查看 ↗</RouterLink
      >
    </template>
  </AppWorkspace>
</template>
