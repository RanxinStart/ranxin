<script setup lang="ts">
import type { AutomationParam } from "@shared/automation";

defineProps<{ params: readonly AutomationParam[] }>();
</script>
<template>
  <section v-if="params.length" class="space-y-2 border-t border-line pt-3 text-xs">
    <h3 class="font-medium text-ink">运行参数 · {{ params.length }}</h3>
    <dl class="space-y-2">
      <div
        v-for="param in params"
        :key="param.name"
        class="flex flex-wrap items-baseline justify-between gap-1"
      >
        <dt class="break-all">
          {{ param.label || param.name }}<span v-if="param.required" class="text-ochre"> *</span>
        </dt>
        <dd v-if="param.secret" class="break-all font-mono text-[11px] text-ink-soft">
          RX_INPUT_{{ param.name }} · 已隐藏
        </dd>
        <dd v-else class="break-all text-ink-soft">
          {{ param.name }} ·
          {{ param.defaultValue ? "有默认值" : param.required ? "运行时提供" : "可选" }}
        </dd>
      </div>
    </dl>
  </section>
</template>
