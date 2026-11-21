<script setup lang="ts">
import type { ArchivedSkillDto } from "@/types/skill";

defineProps<{ skills: ArchivedSkillDto[]; busy: boolean }>();
const emit = defineEmits<{ restore: [name: string] }>();
</script>

<template>
  <section class="grid gap-3 rounded-3xl border-2 border-line bg-cream p-5" aria-label="已归档技能">
    <h2 class="text-lg font-bold">已归档技能</h2>
    <p v-if="!skills.length" class="text-sm text-copy">
      {{ busy ? "正在查询…" : "当前文件夹没有已归档技能。" }}
    </p>
    <ul v-else class="grid gap-3">
      <li
        v-for="skill in skills"
        :key="skill.name"
        class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white p-3"
      >
        <div class="min-w-0">
          <h3 class="break-all font-mono font-bold">{{ skill.name }}</h3>
          <p class="text-sm text-copy">
            {{ skill.active_version ? `默认版本 ${skill.active_version}` : "尚无已发布版本" }}
          </p>
        </div>
        <button
          type="button"
          class="rounded-full border border-line bg-candy-mint px-3 py-2 text-sm font-bold"
          :disabled="busy"
          @click="emit('restore', skill.name)"
        >
          恢复技能
        </button>
      </li>
    </ul>
  </section>
</template>
