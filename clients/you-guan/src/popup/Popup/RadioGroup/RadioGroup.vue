<script lang="tsx" setup>
import { usePopupAll } from "@stardev/fn-component-gen";
import { MdApps } from "@vicons/ionicons4";
import type { MenuMixedOption } from "naive-ui/es/menu/src/interface";
import type { VNode } from "vue";

type TRadioGroupOption = MenuMixedOption & {
  key: string;
  label: string;
  icon?: () => VNode;
};
type TProps = {
  options: TRadioGroupOption[];
  selected?: string;
};
const props = defineProps<TProps>();

const { visible, confirm, close } = usePopupAll();

const handlePositiveClick = () => {
  confirm({
    dir: selected.value,
  });
};
const handleNegativeClick = () => {
  close(null);
};
const selected = ref(props.selected || null);

const menuOptions = computed(() => {
  return props.options.map((item) => ({
    ...item,
    icon: item.icon || (() => <MdApps />),
  }));
});
</script>
<template>
  <n-modal
    @contextmenu="(e:any) => e.preventDefault()"
    v-model:show="visible"
    style="background-color: #fff"
  >
    <div class="p-5">
      <p class="m-0 mb-4 text-base font-medium text-[#333]">可以选择的应用程序</p>
      <n-menu
        class="max-h-[70vh] mb-6 rounded overflow-y-auto"
        :options="menuOptions"
        key-field="key"
        label-field="label"
        children-field="children"
        v-model:value="selected"
        :indent="8"
      />
      <div class="flex justify-end gap-3">
        <n-button type="primary" @click="handleNegativeClick">取消</n-button>
        <n-button type="primary" @click="handlePositiveClick">确认</n-button>
      </div>
    </div>
  </n-modal>
</template>
