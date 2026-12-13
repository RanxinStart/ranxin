<script setup lang="ts">
import { computed } from "vue";
import type { RoleGroup, Source } from "../types";

const props = defineProps<{
  group: RoleGroup;
  choices: Record<string, Source>;
  notes: Record<string, string>;
}>();

const emit = defineEmits<{
  (e: "setPart", id: string, src: Source): void;
  (e: "setGroup", groupId: string, src: Source): void;
  (e: "setNote", id: string, value: string): void;
}>();

const sources: readonly Source[] = [1, 2];

const c1 = computed(() => props.group.parts.filter((part) => props.choices[part.id] !== 2).length);
const c2 = computed(() => props.group.parts.length - c1.value);
const ratio = computed(() => (c1.value / props.group.parts.length) * 100);
const barStyle = computed(() => ({
  background: `linear-gradient(90deg, var(--color-ink) 0 ${ratio.value}%, var(--color-gold) ${ratio.value}% 100%)`,
}));

function note(id: string): string {
  return props.notes[id] ?? "";
}
</script>

<template>
  <details class="glass-card group overflow-hidden" open>
    <summary
      class="flex cursor-pointer list-none items-center gap-3 px-4 py-3 transition-colors hover:bg-paper-soft/70"
    >
      <span class="font-mono text-xs text-ink-mute">{{ group.id }}</span>
      <span class="font-serif text-sm font-semibold text-ink">{{ group.name }}</span>
      <span class="text-xs text-ink-mute">{{ group.hint }}</span>
      <span class="ml-auto font-mono text-xs text-ink-dim"> 图1 {{ c1 }} · 图2 {{ c2 }} </span>
      <span class="h-1.5 w-16 rounded-full" :style="barStyle" />
      <span class="flex gap-1">
        <button
          type="button"
          class="rounded-button border border-gold-line/60 px-2 py-0.5 text-[11px] text-ink-dim hover:border-gold hover:text-gold"
          @click.stop="emit('setGroup', group.id, 1)"
        >
          全图1
        </button>
        <button
          type="button"
          class="rounded-button border border-gold-line/60 px-2 py-0.5 text-[11px] text-gold hover:border-gold"
          @click.stop="emit('setGroup', group.id, 2)"
        >
          全图2
        </button>
      </span>
    </summary>

    <div class="border-t border-gold-line/40 px-4 py-2">
      <div
        v-for="part in group.parts"
        :key="part.id"
        class="flex flex-wrap items-center gap-2 border-b border-dashed border-gold-line/40 py-2 last:border-b-0"
        :class="choices[part.id] === 2 ? 'bg-gold/[0.07]' : 'bg-ink/[0.03]'"
      >
        <span
          class="h-4 w-0.5 shrink-0"
          :class="choices[part.id] === 2 ? 'bg-gold' : 'bg-ink/25'"
        />
        <span class="w-24 shrink-0 text-sm text-ink">{{ part.name }}</span>
        <div
          class="flex shrink-0 overflow-hidden rounded-button border border-gold-line/60"
          :aria-label="`${part.name} 取图来源`"
        >
          <button
            v-for="src in sources"
            :key="src"
            type="button"
            :aria-pressed="(choices[part.id] ?? 1) === src"
            class="px-3 py-0.5 text-xs transition-colors"
            :class="
              (choices[part.id] ?? 1) === src
                ? src === 2
                  ? 'bg-gold text-white'
                  : 'bg-ink text-white'
                : 'text-ink-dim hover:bg-paper-deep'
            "
            @click="emit('setPart', part.id, src)"
            @keydown.left.prevent="emit('setPart', part.id, 1)"
            @keydown.right.prevent="emit('setPart', part.id, 2)"
          >
            图{{ src }}
          </button>
        </div>
        <input
          class="min-w-40 flex-1 rounded-button border border-gold-line/50 bg-paper-soft/60 px-2 py-1 text-xs text-ink outline-none placeholder:text-ink-mute focus:border-gold"
          type="text"
          maxlength="60"
          :value="note(part.id)"
          :placeholder="part.ph"
          @input="emit('setNote', part.id, ($event.target as HTMLInputElement).value)"
        >
      </div>
    </div>
  </details>
</template>
