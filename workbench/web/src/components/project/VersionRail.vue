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
  <aside class="lg:sticky lg:top-6">
    <div class="flex items-center justify-between border-b border-ink pb-2">
      <p class="font-mono text-[10px] tracking-[0.24em] text-ink-soft">WORKFLOW / VERSIONS</p>
      <span class="font-mono text-[10px] text-ink-soft">{{ versions.length }}</span>
    </div>
    <ol class="mt-1">
      <li v-for="version in versions" :key="version.key" class="border-b border-line/70">
        <button
          type="button"
          class="flex w-full items-start gap-2 py-2.5 text-left transition-colors"
          :class="versionActive(version.key) ? 'text-ink' : 'text-ink-soft hover:text-ink'"
          @click="$emit('selectVersion', version.key)"
        >
          <span
            class="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
            :class="versionActive(version.key) ? 'bg-green' : 'bg-line'"
          />
          <span class="min-w-0 flex-1">
            <span class="flex items-baseline gap-1.5 font-mono text-xs">
              {{ version.label }}
              <span v-if="version.conflict" class="text-ochre" title="目录与文件名版本标记不一致"
                >!</span
              >
              <span
                v-if="versionActive(version.key)"
                class="ml-auto font-mono text-[9px] uppercase tracking-widest text-green"
              >
                当前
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

    <div class="mt-6 flex items-center justify-between border-b border-ink pb-2">
      <p class="font-mono text-[10px] tracking-[0.24em] text-ink-soft">SNAPSHOTS</p>
      <span class="font-mono text-[10px] text-ink-soft">{{ snapshots.length }}</span>
    </div>
    <ol class="mt-1">
      <li v-for="snapshot in snapshots" :key="snapshot.id" class="border-b border-line/70">
        <button
          type="button"
          class="flex w-full items-start gap-2 py-2.5 text-left transition-colors"
          :class="activeSnapshot === snapshot.id ? 'text-ink' : 'text-ink-soft hover:text-ink'"
          @click="$emit('selectSnapshot', snapshot.id)"
        >
          <span
            class="mt-1.5 h-1.5 w-1.5 shrink-0 rotate-45"
            :class="activeSnapshot === snapshot.id ? 'bg-ochre' : 'bg-line'"
          />
          <span class="min-w-0 flex-1">
            <span class="flex items-baseline gap-1.5 font-serif text-xs">
              <span class="truncate">{{ snapshot.title }}</span>
              <span
                v-if="activeSnapshot === snapshot.id"
                class="ml-auto shrink-0 font-mono text-[9px] uppercase tracking-widest text-ochre"
              >
                查看
              </span>
            </span>
            <span class="mt-0.5 block font-mono text-[10px] text-ink-soft">
              {{ formatDateTime(snapshot.createdAt) }}
              · {{ snapshot.artifactCount }} 件
            </span>
          </span>
        </button>
      </li>
      <li v-if="snapshots.length === 0" class="py-3 text-[11px] leading-5 text-ink-soft">
        还没有快照。记录一次，即可固定当前说明与资源指纹。
      </li>
    </ol>
  </aside>
</template>
