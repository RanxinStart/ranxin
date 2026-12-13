<template>
  <button
    type="button"
    class="check-tag"
    :class="[`is-${size}`, { 'is-checked': checked }]"
    :role="action ? 'button' : 'checkbox'"
    :aria-checked="action ? undefined : checked"
    :disabled="disabled"
    @click="action ? emit('activate') : toggle()"
  >
    <span v-if="icon" class="tag-icon" aria-hidden="true">{{ icon }}</span>
    <span class="tag-label">
      <slot>{{ label }}</slot>
      <span v-if="badge" class="tag-badge">{{ badge }}</span>
    </span>
  </button>
</template>

<script setup lang="ts">
/**
 * CheckTag —— 整块可选的标签，替代「方形勾选框 + 文字」的写法。
 *
 * 视觉基线取自游戏详情页启动器选项（`.launcher-chip`）：
 * 胶囊描边 + 极淡白底，选中时换粉边 + 紫色底 + 浅粉字。
 * 没有方框、没有勾、没有渐变和动效 —— 选中感完全来自整块配色变化。
 * **全站只用这一套**，不再出现第二种选择样式。
 *
 * 语义仍是 checkbox：`role="checkbox"` + `aria-checked`，键盘 Space / Enter 可切换，
 * 禁用时不可聚焦（原生 button disabled）。
 */
type TProps = {
  /** 是否选中（v-model） */
  modelValue?: boolean;
  /** 主文本；需要更复杂的内容时用默认插槽 */
  label?: string;
  /** 尾部小徽标，如「未实现」 */
  badge?: string;
  /** 前置符号，如 ◆ ⚡ Ｍ；不传就不占位 */
  icon?: string;
  disabled?: boolean;
  /** 尺寸，只影响内边距与字号 */
  size?: "sm" | "md" | "lg";
  /** 动作模式：外观不变，但语义是「点开某个界面」而不是勾选 */
  action?: boolean;
};

const props = withDefaults(defineProps<TProps>(), {
  modelValue: false,
  label: "",
  badge: "",
  icon: "",
  disabled: false,
  size: "md",
  action: false,
});

const emit = defineEmits<{
  (e: "update:modelValue", value: boolean): void;
  (e: "change", value: boolean): void;
  (e: "activate"): void;
}>();

const checked = computed(() => props.modelValue);

function toggle() {
  if (props.disabled) return;
  const next = !checked.value;
  emit("update:modelValue", next);
  emit("change", next);
}
</script>

<style lang="scss" scoped>
.check-tag {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 14px;
  border-radius: 999px;
  border: 1px solid var(--color-border-purple-3);
  background: rgba(255, 255, 255, 0.04);
  color: var(--color-text-muted-3);
  font-size: 12px;
  font-family: inherit;
  line-height: 1.4;
  cursor: pointer;
  transition: all 0.2s ease;
  user-select: none;

  // ─── 尺寸 ─────────────────────────────────────────────────────────────────
  &.is-sm {
    gap: 4px;
    padding: 3px 10px;
    font-size: 11px;
  }

  &.is-lg {
    gap: 6px;
    padding: 6px 18px;
    font-size: 13px;
  }

  // ─── 悬停：只亮描边和一层极淡的粉 ──────────────────────────────────────────
  &:hover:not(:disabled) {
    border-color: var(--color-border-pink-hover);
    background: rgba(255, 143, 163, 0.08);
  }

  &:focus-visible {
    outline: 2px solid var(--color-primary);
    outline-offset: 2px;
  }

  // ─── 选中：粉边 + 紫底 + 浅粉字（与启动器 chip 完全一致） ───────────────────
  &.is-checked {
    border-color: var(--color-primary);
    background: rgba(147, 112, 219, 0.18);
    color: var(--color-primary-light);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.tag-icon {
  flex: 0 0 auto;
  font-size: 12px;
  line-height: 1;
  opacity: 0.85;

  .is-checked & {
    opacity: 1;
  }
}

// 插槽内容按行内 flex 排，允许调用方塞进小徽标
.tag-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

// 尾部徽标（「未实现」这类状态说明），与标签本身同一套配色
.tag-badge {
  flex: 0 0 auto;
  font-size: 9px;
  line-height: 1.4;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.08);
  color: var(--color-text-muted-3);
}
</style>
