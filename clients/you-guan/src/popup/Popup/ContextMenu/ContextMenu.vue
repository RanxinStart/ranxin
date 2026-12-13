<template>
  <Teleport to="body">
    <div
      v-if="visible"
      class="fixed inset-0 z-[99999]"
      @click="close(null)"
      @contextmenu.prevent="close(null)"
      @wheel="close(null)"
    >
      <div
        class="fixed bg-[var(--color-bg-panel)] border border-[var(--color-border-purple-4)] rounded-lg shadow-xl py-1 min-w-[160px]"
        :style="{ left: x + 'px', top: y + 'px' }"
        @click.stop
      >
        <button
          v-for="item in options"
          :key="String(item.key)"
          class="w-full text-left px-4 py-2 text-sm text-[var(--color-text-primary)] transition-colors hover:bg-[var(--color-bg-pink)] hover:text-[var(--color-primary-light)]"
          @click="handleSelect(item.key, item)"
        >
          {{ item.label }}
        </button>
      </div>
    </div>
  </Teleport>
</template>

<script lang="tsx" setup>
import { getMousePosition } from "@/utils/vueuse";
import { usePopupAll } from "@stardev/fn-component-gen";

interface ContextMenuItem {
  key: string | number;
  label: string;
  props?: Record<string, any>;
}

interface ContextMenuProps {
  options: ContextMenuItem[];
}

defineProps<ContextMenuProps>();

const { visible, confirm, close } = usePopupAll();

const { x, y } = getMousePosition();

const handleSelect = (key: string | number, option: ContextMenuItem) => {
  option.props?.onClick?.();
  confirm({
    selectedKey: key,
    selectedOption: option,
  });
};
</script>
