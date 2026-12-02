<script setup lang="ts">
import { formatDateTime } from "@/lib/format";
import type { SnapshotSummary, VersionView } from "@/types/workbench";

const props = defineProps<{
  versions: VersionView[];
  snapshots: SnapshotSummary[];
  activeVersion: string | null;
  activeSnapshot: string | null;
}>();

defineEmits<{
  selectVersion: [key: string];
  selectSnapshot: [id: string];
}>();

function versionActive(key: string): boolean {
  return props.activeSnapshot === null && props.activeVersion === key;
}
</script>

<template>
  <nav aria-label="版本与快照">
    <div class="flex items-center justify-between px-1 pb-2">
      <h2 class="text-sm font-semibold">命名版本</h2>
      <span class="font-mono text-[10px] text-ink-soft">{{ versions.length }}</span>
    </div>
    <ol v-if="versions.length" class="panel divide-y divide-line/70 p-1">
      <li v-for="version in versions" :key="version.key">
        <button
          type="button"
          class="flex w-full items-start gap-2 rounded-md px-2 py-2.5 text-left transition-colors hover:bg-accent-soft/60"
          :class="versionActive(version.key) ? 'bg-accent-soft text-accent' : 'text-ink-soft'"
          :aria-pressed="versionActive(version.key)"
          @click="$emit('selectVersion', version.key)"
        >
          <span
            class="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
            :class="versionActive(version.key) ? 'bg-accent' : 'bg-line'"
          />
          <span class="min-w-0 flex-1">
            <span class="flex items-baseline gap-1.5 font-mono text-xs">
              {{ version.label }}
              <span v-if="version.conflict" class="text-ochre" title="版本标记冲突">!</span>
              <span
                v-if="versionActive(version.key)"
                class="ml-auto font-mono text-[9px] uppercase tracking-widest text-accent"
              >
                查看中
              </span>
            </span>
            <span class="mt-0.5 block font-mono text-[10px] text-ink-soft">
              {{ version.count }}
              件 · {{ formatDateTime(version.updatedAt) }}
            </span>
          </span>
        </button>
      </li>
    </ol>
    <p v-if="!versions.length" class="py-3 text-xs text-ink-soft">还没有已登记的版本资源。</p>

    <div class="mt-6 flex items-center justify-between px-1 pb-2">
      <h2 class="text-sm font-semibold">历史快照</h2>
      <span class="font-mono text-[10px] text-ink-soft">{{ snapshots.length }}</span>
    </div>
    <ol v-if="snapshots.length" class="panel divide-y divide-line/70 p-1">
      <li v-for="snapshot in snapshots" :key="snapshot.id">
        <button
          type="button"
          class="flex w-full items-start gap-2 rounded-md px-2 py-2.5 text-left transition-colors hover:bg-paper-deep/70"
          :class="activeSnapshot === snapshot.id ? 'bg-paper-deep text-ink' : 'text-ink-soft'"
          :aria-pressed="activeSnapshot === snapshot.id"
          @click="$emit('selectSnapshot', snapshot.id)"
        >
          <span
            class="mt-1.5 h-1.5 w-1.5 shrink-0 rotate-45"
            :class="activeSnapshot === snapshot.id ? 'bg-ochre' : 'bg-line'"
          />
          <span class="min-w-0 flex-1">
            <span class="flex items-baseline gap-1.5 text-xs">
              <span class="truncate">{{ snapshot.title }}</span>
              <span
                v-if="activeSnapshot === snapshot.id"
                class="ml-auto shrink-0 font-mono text-[9px] uppercase tracking-widest text-ochre"
              >
                查看中
              </span>
            </span>
            <span class="mt-0.5 block font-mono text-[10px] text-ink-soft">
              {{ formatDateTime(snapshot.createdAt) }}
              · {{ snapshot.artifactCount }} 件
            </span>
          </span>
        </button>
      </li>
    </ol>
    <p v-else class="py-3 text-xs leading-5 text-ink-soft">记录快照可固定当时的说明与资源指纹。</p>
  </nav>
</template>
