<script lang="tsx" setup>
import { usePopupAll } from "@stardev/fn-component-gen";
import { useMessage } from "naive-ui";

const message = useMessage();
const { visible, confirm, close } = usePopupAll();

const imageData = ref<string | null>(null);

const handlePaste = async (event: ClipboardEvent) => {
  const items = event.clipboardData?.items;
  if (!items) return;

  let imageFound = false;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.type.indexOf("image") !== -1) {
      const file = item.getAsFile();
      if (file) {
        const reader = new FileReader();
        reader.onload = (e) => {
          imageData.value = e.target?.result as string;
        };
        reader.readAsDataURL(file);
        imageFound = true;
      }
      break;
    }
  }

  if (!imageFound) {
    message.warning("当前剪切板没有图片");
  }
};

const handlePositiveClick = () => {
  if (!imageData.value) {
    message.warning("请先添加图片");
    return;
  }
  confirm({
    imageBase64: imageData.value,
  });
};

const handleNegativeClick = () => {
  close(null);
};

onMounted(() => {
  window.addEventListener("paste", handlePaste);
});

onUnmounted(() => {
  window.removeEventListener("paste", handlePaste);
});
</script>

<template>
  <n-modal v-model:show="visible" style="background-color: #fff">
    <div class="p-5 min-w-[600px]">
      <p class="m-0 mb-4 text-base font-medium text-[#333]">添加图片</p>
      <div class="w-full h-[300px] rounded flex items-center justify-center mb-4 overflow-hidden"
        :class="imageData ? 'border-2 border-solid border-[#d9d9d9] bg-white' : 'border-2 border-dashed border-[#d9d9d9] bg-[#fafafa]'"
      >
        <img
          v-if="imageData"
          :src="imageData"
          alt="截图"
          class="max-w-full max-h-full object-contain"
        />
        <span v-else class="text-[#999] text-sm text-center p-5">请截图再通过Ctrl+V添加图片</span>
      </div>
      <div class="flex justify-end gap-3">
        <n-button type="primary" @click="handleNegativeClick">取消</n-button>
        <n-button type="primary" @click="handlePositiveClick">确认</n-button>
      </div>
    </div>
  </n-modal>
</template>
