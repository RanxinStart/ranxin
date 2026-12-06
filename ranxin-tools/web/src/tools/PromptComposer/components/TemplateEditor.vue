<script setup lang="ts">
defineProps<{
  template: string;
  extra: string;
  missingParts: boolean;
}>();

const emit = defineEmits<{
  (e: "update:template", value: string): void;
  (e: "update:extra", value: string): void;
  (e: "reset"): void;
}>();
</script>

<template>
  <section class="glass-card p-4">
    <div class="mb-3 flex items-center gap-3">
      <h3 class="font-serif text-sm font-semibold text-ink">模板与补充要求</h3>
      <button
        type="button"
        class="ml-auto rounded-button border border-gold-line/60 px-2 py-1 text-xs text-ink-dim hover:border-gold hover:text-gold"
        @click="emit('reset')"
      >
        恢复默认模板
      </button>
    </div>

    <label for="prompt-template" class="mb-1 block text-xs text-ink-mute">
      提示词模板（保留 COUNT / PARTS / EXTRA 三个占位符）
    </label>
    <textarea
      id="prompt-template"
      class="h-64 w-full resize-y rounded-button border border-gold-line/60 bg-paper-soft/70 p-3 font-mono text-xs leading-relaxed text-ink outline-none focus:border-gold"
      :value="template"
      spellcheck="false"
      @input="emit('update:template', ($event.target as HTMLTextAreaElement).value)"
    />
    <p v-if="missingParts" class="mt-2 text-xs text-sakura-deep">
      模板缺少 PARTS 占位符，部位清单不会出现在结果里。
    </p>

    <label for="prompt-extra" class="mb-1 mt-4 block text-xs text-ink-mute">补充要求（可选）</label>
    <textarea
      id="prompt-extra"
      class="h-20 w-full resize-y rounded-button border border-gold-line/60 bg-paper-soft/70 p-3 text-xs leading-relaxed text-ink outline-none placeholder:text-ink-mute focus:border-gold"
      placeholder="例如：统一为暖色调、避免多余文字……"
      :value="extra"
      @input="emit('update:extra', ($event.target as HTMLTextAreaElement).value)"
    />
  </section>
</template>
