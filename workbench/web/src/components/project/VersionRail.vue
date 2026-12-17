<script setup lang="ts">
import { History, Layers } from "@lucide/vue";
import { formatDateTime } from "@/lib/format";
import type { SnapshotSummary, VersionView } from "@/types/workbench";

defineProps<{
  versions: VersionView[];
  snapshots: SnapshotSummary[];
  activeVersion: string | null;
  activeSnapshot: string | null;
}>();

defineEmits<{
  selectVersion: [key: string];
  selectSnapshot: [id: string];
}>();
</script>

<template>
  <nav aria-label="版本与快照" class="p-2">
    <h2 class="flex items-center gap-1.5 px-2 py-2 text-xs font-semibold text-ink-soft">
      <Layers :size="14" aria-hidden="true" />命名版本
      <span class="ml-auto text-[11px] tabular-nums">{{ versions.length }}</span>
    </h2>
    <ol v-if="versions.length" class="space-y-0.5">
      <li v-for="version in versions" :key="version.key">
        <button
          type="button"
          class="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-paper-deep aria-pressed:bg-accent-soft aria-pressed:font-semibold aria-pressed:text-accent"
          :aria-pressed="activeVersion === version.key"
          :title="version.label + ' · ' + formatDateTime(version.updatedAt)"
          @click="$emit('selectVersion', version.key)"
        >
          <span class="min-w-0 flex-1 truncate">{{ version.label }}</span>
          <span v-if="version.conflict" class="text-ochre" title="版本标记冲突">!</span>
          <span class="text-[11px] tabular-nums text-ink-soft">{{ version.count }} 件</span>
        </button>
      </li>
    </ol>
    <p v-else class="px-2 py-1 text-xs text-ink-soft">暂无版本资源</p>
    <h2 class="mt-3 flex items-center gap-1.5 px-2 py-2 text-xs font-semibold text-ink-soft">
      <History :size="14" aria-hidden="true" />历史快照
      <span class="ml-auto text-[11px] tabular-nums">{{ snapshots.length }}</span>
    </h2>
    <ol v-if="snapshots.length" class="space-y-0.5">
      <li v-for="snapshot in snapshots" :key="snapshot.id">
        <button
          type="button"
          class="block w-full rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-paper-deep aria-pressed:bg-accent-soft aria-pressed:text-accent"
          :title="snapshot.title"
          :aria-pressed="activeSnapshot === snapshot.id"
          @click="$emit('selectSnapshot', snapshot.id)"
        >
          <span class="block truncate font-medium">{{ snapshot.title }}</span>
          <span class="block text-[11px] tabular-nums text-ink-soft">
            {{ formatDateTime(snapshot.createdAt) }}
            · {{ snapshot.artifactCount }} 件
          </span>
        </button>
      </li>
    </ol>
    <p v-else class="px-2 py-1 text-xs leading-5 text-ink-soft">
      记录快照可固定当时的说明与资源指纹。
    </p>
  </nav>
</template>
