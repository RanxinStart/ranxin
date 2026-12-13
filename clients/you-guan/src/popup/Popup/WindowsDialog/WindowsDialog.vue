<script lang="tsx" setup>
import { usePopupAll } from "@stardev/fn-component-gen";
import { IosClose } from "@vicons/ionicons4";
import { VNode } from "vue";

const { visible, confirm, close } = usePopupAll();

type TProps = {
  title?: string;
  width?: string | number;
  height?: string | number;
  showClose?: boolean;
  content?: string | VNode;
};
const props = withDefaults(defineProps<TProps>(), {
  showClose: true,
});

const dialogWidth = computed(() => {
  if (typeof props.width === "number") {
    return `${props.width}px`;
  }
  return props.width || "330px";
});

const dialogHeight = computed(() => {
  if (typeof props.height === "number") {
    return `${props.height}px`;
  }
  return props.height || "auto";
});

const handleConfirm = () => {
  confirm({
    confirmed: true,
    data: null,
  });
};

const handleClose = () => {
  close({
    confirmed: false,
    data: null,
  });
};
</script>

<template>
  <n-modal
    @contextmenu="(e:any) => e.preventDefault()"
    v-model:show="visible"
    :mask-closable="false"
    :closable="false"
    :auto-focus="false"
    style="background: transparent"
  >
    <div
      class="bg-white rounded-lg shadow-[0_8px_32px_rgba(0,0,0,0.2)] flex flex-col border border-[var(--theme-color)] min-h-[200px] max-h-[80vh] overflow-y-auto"
      :style="{
        width: dialogWidth,
        height: dialogHeight,
      }"
    >
      <div class="h-8 bg-[var(--theme-color)] border-b border-[#d0d0d0] flex items-center justify-between pl-2 select-none">
        <div class="flex items-center gap-2 flex-1 min-w-0">
          <span v-if="false" class="text-base shrink-0">📄</span>
          <span class="text-sm font-normal text-[var(--theme-recolor)] overflow-hidden text-ellipsis whitespace-nowrap">{{ title || "对话框" }}</span>
        </div>
        <div class="flex items-center gap-0.5 shrink-0">
          <div
            v-if="showClose !== false"
            class="title-bar-button -mt-0.5 w-8 h-8 flex items-center justify-center cursor-pointer bg-transparent transition-colors text-base text-[var(--theme-recolor)]"
            @click="handleClose"
          >
            <IosClose fill="var(--theme-recolor)" />
          </div>
        </div>
      </div>

      <div class="flex-1 p-5 overflow-y-auto min-h-[60px] bg-[#f9f9f9] text-[var(--text-color)]">
        <slot>
          <p v-if="typeof content === 'string'" class="m-0 text-sm text-[#333] leading-relaxed">
            {{ content }}
          </p>
          <component v-else :is="content" />
        </slot>
      </div>

      <div class="px-5 py-3 bg-[#f9f9f9]">
        <div class="flex justify-end gap-2">
          <n-button @click="handleClose">取消</n-button>
          <n-button type="primary" @click="handleConfirm">确定</n-button>
        </div>
      </div>
    </div>
  </n-modal>
</template>

<style lang="scss" scoped>
.title-bar-button:hover {
  background-color: #e81123;
}
</style>
