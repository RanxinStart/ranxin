<script setup lang="ts">
import { Archive, ArchiveRestore } from "@lucide/vue";
import { formatDate } from "@/lib/skillAnalytics";
import type { ArchivedSkillDto } from "@/types/skill";

defineProps<{ skills: ArchivedSkillDto[]; busy: boolean }>();
const emit = defineEmits<{ restore: [name: string] }>();
</script>

<template>
  <section class="surface-panel overflow-hidden" aria-label="已归档技能">
    <header class="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
      <div class="flex items-center gap-2">
        <Archive :size="17" class="text-accent" />
        <h2 class="text-base font-semibold">已归档技能</h2>
        <span class="rounded bg-soft px-1.5 py-0.5 font-mono text-xs text-muted">{{
          skills.length
        }}</span>
      </div>
      <span class="text-xs text-muted">归档后目录与 HTTP Agent API 不可访问</span>
    </header>

    <p v-if="!skills.length" class="px-6 py-14 text-center text-sm text-muted">
      {{ busy ? "正在查询…" : "当前空间没有已归档技能。" }}
    </p>

    <ul v-else class="divide-y divide-line">
      <li
        v-for="skill in skills"
        :key="skill.name"
        class="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
      >
        <div class="min-w-0">
          <h3 class="font-mono text-sm font-semibold break-all">{{ skill.name }}</h3>
          <p class="mt-1 text-xs text-muted">
            {{ skill.active_version ? `原默认版本 v${skill.active_version}` : "尚无已发布版本" }} ·
            归档于
            {{ formatDate(skill.archived_at) }}
          </p>
        </div>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg border border-accent/25 bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent transition-colors hover:border-accent/50"
          :disabled="busy"
          @click="emit('restore', skill.name)"
        >
          <ArchiveRestore :size="14" />
          恢复技能
        </button>
      </li>
    </ul>
  </section>
</template>
