<script setup lang="ts">
import { History, Images, Layers } from "@lucide/vue";
import { computed } from "vue";
import { formatDateTime } from "@/lib/format";
import type { ArtifactView, SnapshotSummary, VersionView } from "@/types/workbench";

const props = defineProps<{
  artifacts: ArtifactView[];
  versions: VersionView[];
  snapshots: SnapshotSummary[];
  activeVersion: string | null;
  activeSnapshot: string | null;
}>();

defineEmits<{
  selectVersion: [key: string | null];
  selectSnapshot: [id: string];
}>();
const entries = computed(() => {
  const names = new Map(props.artifacts.map((item) => [item.id, item.title]));
  return props.versions
    .map((version) => ({
      ...version,
      sample: version.artifactIds
        .slice(0, 2)
        .map((id) => names.get(id))
        .filter(Boolean)
        .join("、"),
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
});
</script>

<template>
  <nav aria-label="版本与快照" class="p-2">
    <button
      type="button"
      class="flex w-full items-center gap-1.5 rounded-lg px-2 py-2 text-[13px] font-semibold hover:bg-paper-deep aria-pressed:bg-accent-soft aria-pressed:text-accent"
      :aria-pressed="!activeVersion && !activeSnapshot"
      data-gallery-all
      @click="$emit('selectVersion', null)"
    >
      <Images :size="15" aria-hidden="true" />全部作品
      <span class="ml-auto text-xs font-normal tabular-nums">{{ artifacts.length }}</span>
    </button>
    <h2 class="mt-2 flex items-center gap-1.5 px-2 py-2 text-xs font-semibold text-ink-soft">
      <Layers :size="14" aria-hidden="true" />按版本筛选
      <span class="ml-auto text-[11px] tabular-nums">{{ versions.length }}</span>
    </h2>
    <p v-if="versions.length" class="px-2 pb-1.5 text-[11px] leading-4 text-ink-soft">
      按项目分组或文件名归类，不代表整套作品迭代。
    </p>
    <ol v-if="versions.length" class="space-y-0.5">
      <li v-for="version in entries" :key="version.key">
        <button
          type="button"
          class="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1.5 gap-y-0.5 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-paper-deep aria-pressed:bg-accent-soft aria-pressed:font-semibold aria-pressed:text-accent"
          :data-version-filter="version.key"
          :aria-pressed="activeVersion === version.key"
          :title="version.label + ' · ' + formatDateTime(version.updatedAt)"
          @click="$emit('selectVersion', version.key)"
        >
          <span class="truncate">
            <span v-if="version.conflict" class="text-ochre" title="版本标记冲突">!</span>
            {{ version.label }}
          </span>
          <span class="text-[11px] tabular-nums text-ink-soft">{{ version.count }} 件</span>
          <span
            v-if="version.sample"
            class="col-span-2 truncate text-[11px] font-normal text-ink-soft"
            :title="version.sample"
          >
            {{ version.sample }}
          </span>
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
