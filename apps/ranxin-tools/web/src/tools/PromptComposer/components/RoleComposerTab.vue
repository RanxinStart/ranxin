<script setup lang="ts">
import { computed } from "vue";
import { useRoleComposer } from "../composables/useRoleComposer";
import { PRESET_ROWS, PRESETS, presetCount } from "../data/presets";
import { ROLE_GROUPS } from "../data/roleParts";
import type { Source } from "../types";
import PromptPreviewPanel from "./PromptPreviewPanel.vue";
import RolePartGroup from "./RolePartGroup.vue";
import TemplateEditor from "./TemplateEditor.vue";

const {
  state,
  result,
  activePreset,
  setPart,
  setGroup,
  setNote,
  applyPreset,
  resetTemplate,
  resetAll,
} = useRoleComposer();

const total = computed(() => result.value.counts[1] + result.value.counts[2]);
const barStyle = computed(() => ({
  background: `linear-gradient(90deg, var(--color-ink) 0 ${(result.value.counts[1] / (total.value || 1)) * 100}%, var(--color-gold) ${(result.value.counts[1] / (total.value || 1)) * 100}% 100%)`,
}));

function presetTitle(name: string): string {
  const preset = PRESETS[name];
  if (!preset) return name;
  const counts = presetCount(name);
  return counts ? `${preset.tip}（${counts}）` : preset.tip;
}

defineExpose({ getText: () => result.value.text });
</script>

<template>
  <div
    class="grid h-full gap-5 overflow-y-auto px-5 pb-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]"
  >
    <div class="min-w-0 space-y-4">
      <section class="glass-card p-4">
        <div class="flex flex-wrap items-baseline gap-3">
          <h2 class="font-serif text-base font-semibold text-ink">角色部位替换</h2>
          <span class="text-xs text-ink-mute">
            按上传顺序称两张参考图为图1（主体基底）与图2（替换来源）；这里只产出提示词，不接收图片。
          </span>
        </div>
      </section>

      <section class="glass-card p-4">
        <div class="mb-3 flex flex-wrap items-center gap-2">
          <h3 class="font-serif text-sm font-semibold text-ink">快速方案</h3>
          <span class="text-xs text-ink-mute">整块重绘连画法取图2；单点微调保留图1画法</span>
          <button
            type="button"
            class="ml-auto rounded-button border border-gold-line/60 px-2 py-1 text-xs text-ink-dim hover:border-gold hover:text-gold"
            @click="resetAll"
          >
            重置全部
          </button>
        </div>
        <div
          v-for="row in PRESET_ROWS"
          :key="row.tag"
          class="mb-2 flex flex-wrap items-center gap-2 last:mb-0"
        >
          <span class="w-8 shrink-0 font-mono text-[11px] text-ink-mute">{{ row.tag }}</span>
          <button
            v-for="name in row.names"
            :key="name"
            type="button"
            class="rounded-button border px-2 py-1 text-xs transition-colors"
            :class="
              activePreset === name
                ? 'border-gold bg-gold/10 text-gold'
                : 'border-gold-line/50 text-ink-dim hover:border-gold hover:text-gold'
            "
            :title="presetTitle(name)"
            :aria-pressed="activePreset === name"
            @click="applyPreset(name)"
          >
            {{ PRESETS[name]?.label ?? name }}
          </button>
        </div>
      </section>

      <section class="glass-card flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
        <span class="font-mono text-xs text-ink-mute">{{ result.text.length }} 字</span>
        <span class="font-mono text-xs text-ink">图1 {{ result.counts[1] }}</span>
        <span class="font-mono text-xs text-gold">图2 {{ result.counts[2] }}</span>
        <span class="h-1.5 min-w-24 flex-1 rounded-full" :style="barStyle" />
        <span class="text-xs text-ink-mute">共 {{ total }} 个部位</span>
      </section>

      <RolePartGroup
        v-for="group in ROLE_GROUPS"
        :key="group.id"
        :group="group"
        :choices="state.choices"
        :notes="state.notes"
        @set-part="(id: string, src: Source) => setPart(id, src)"
        @set-group="(id: string, src: Source) => setGroup(id, src)"
        @set-note="(id: string, value: string) => setNote(id, value)"
      />

      <TemplateEditor
        :template="state.template"
        :extra="state.extra"
        :missing-parts="result.missingParts"
        @update:template="(value: string) => (state.template = value)"
        @update:extra="(value: string) => (state.extra = value)"
        @reset="resetTemplate"
      />
    </div>

    <PromptPreviewPanel
      class="xl:sticky xl:top-4 xl:self-start"
      :text="result.text"
      :warning="result.missingParts ? '模板缺少 {{PARTS}}，部位清单未输出。' : ''"
    />
  </div>
</template>
