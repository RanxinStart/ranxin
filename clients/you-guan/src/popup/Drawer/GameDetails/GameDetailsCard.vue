<script lang="ts" setup>
defineProps<{
  title: string;
  isEdit: boolean;
}>();

const emit = defineEmits<{
  (e: 'edit'): void;
  (e: 'save'): void;
}>();
</script>

<template>
  <div class="game-details-card relative z-1 mx-5 my-4">
    <div class="panel-header px-4 py-2.5 flex items-center justify-between">
      <span class="panel-title">◆ {{ title }} ◆</span>
      <div
        class="panel-edit-btn cursor-pointer text-xs text-[var(--color-text-muted-2)] hover:text-[var(--color-primary-light)] transition-colors select-none"
        @click="isEdit ? emit('save') : emit('edit')"
      >
        {{ isEdit ? "保存" : "编辑" }}
      </div>
    </div>
    <div class="panel-content px-4 py-3">
      <slot :is-edit="isEdit" />
    </div>
  </div>
</template>

<style lang="scss" scoped>
.game-details-card {
  position: relative;
  z-index: 2;
  margin: 16px 20px;
  background: linear-gradient(
    135deg,
    var(--color-bg-input),
    var(--color-bg-panel)
  );
  border: 1px solid var(--color-border-purple-3);
  border-radius: 8px;
  overflow: hidden;
}

.panel-header {
  padding: 10px 16px;
  background: linear-gradient(
    90deg,
    var(--color-bg-pink-active),
    var(--color-bg-purple)
  );
  border-bottom: 1px solid var(--color-border-purple-2);
}

.panel-title {
  font-size: 13px;
  color: var(--color-primary-light);
  letter-spacing: 3px;
}

.panel-edit-btn {
  font-size: 12px;
  color: var(--color-text-muted-2);
  cursor: pointer;
  user-select: none;
  transition: color 0.2s ease;

  &:hover {
    color: var(--color-primary-light);
  }
}

.panel-content {
  padding: 12px 16px;
}
</style>