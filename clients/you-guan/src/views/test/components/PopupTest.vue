<script setup lang="ts">
import { usePopupAddImage } from "@/popup/Popup/AddImage";
import { usePopupContextMenu } from "@/popup/Popup/ContextMenu";
import { usePopupImagePreview } from "@/popup/Popup/ImagePreview";
import { usePopupRadioGroup } from "@/popup/Popup/RadioGroup";
import { usePopupWindowsDialog } from "@/popup/Popup/WindowsDialog";

const lastResult = ref<string>("（暂无结果）");

async function testAddImage() {
  try {
    const result = await usePopupAddImage();
    lastResult.value = JSON.stringify(result, null, 2);
  } catch (e) {
    lastResult.value = `错误: ${e}`;
  }
}

async function testContextMenu() {
  try {
    const result = await usePopupContextMenu({
      options: [
        { key: "edit", label: "编辑" },
        { key: "delete", label: "删除" },
        { key: "copy", label: "复制" },
      ],
    });
    lastResult.value = JSON.stringify(result, null, 2);
  } catch (e) {
    lastResult.value = `错误: ${e}`;
  }
}

async function testImagePreview() {
  try {
    await usePopupImagePreview({
      imageSrc: new URL("@/assets/images/default_cover.png", import.meta.url).href,
    });
    lastResult.value = "ImagePreview 已关闭";
  } catch (e) {
    lastResult.value = `错误: ${e}`;
  }
}

async function testRadioGroup() {
  try {
    const result = await usePopupRadioGroup({
      options: [
        { key: "opt1", label: "选项一" },
        { key: "opt2", label: "选项二" },
        { key: "opt3", label: "选项三" },
      ],
    });
    lastResult.value = JSON.stringify(result, null, 2);
  } catch (e) {
    lastResult.value = `错误: ${e}`;
  }
}

async function testWindowsDialog() {
  try {
    const result = await usePopupWindowsDialog({
      title: "测试对话框",
      content: "这是一个测试对话框内容，用于验证 WindowsDialog 组件的层级与交互。",
      width: 400,
      height: "auto",
    });
    lastResult.value = JSON.stringify(result, null, 2);
  } catch (e) {
    lastResult.value = `错误: ${e}`;
  }
}

const popupTests = [
  { name: "AddImage", desc: "图片添加（粘贴/拖入）", handler: testAddImage },
  { name: "ContextMenu", desc: "右键菜单（z-index 99999）", handler: testContextMenu },
  { name: "ImagePreview", desc: "图片预览（缩放/拖动）", handler: testImagePreview },
  { name: "RadioGroup", desc: "单选组弹窗", handler: testRadioGroup },
  { name: "WindowsDialog", desc: "Windows 风格对话框", handler: testWindowsDialog },
];

// 复用样式：按钮 + 结果区
const tailwindStyle = {
  testBtn: 'px-4 py-2.5 rounded-md border border-[var(--color-border-purple-3)] bg-[var(--color-bg-panel)] text-sm text-[var(--text-color)] transition-colors hover:border-[var(--color-border-pink)] hover:text-[var(--color-primary-light)] cursor-pointer text-left',
  resultBox: 'mt-4 p-4 rounded-md bg-[var(--color-bg-deep)] border border-[var(--color-border-purple-2)] text-xs text-[var(--text-color-1)] whitespace-pre-wrap break-all min-h-[80px] font-mono',
} as const;
</script>

<template>
  <div class="space-y-3">
    <p class="text-xs text-[var(--color-text-3)] mb-3">
      点击按钮触发对应弹窗，结果会显示在下方。用于验证弹窗层级、Promise 行为与交互逻辑。
    </p>
    <div class="grid grid-cols-2 gap-3">
      <button
        v-for="item in popupTests"
        :key="item.name"
        :class="tailwindStyle.testBtn"
        @click="item.handler"
      >
        <div class="font-medium text-[var(--color-primary-light)]">{{ item.name }}</div>
        <div class="text-[11px] text-[var(--color-text-2)] mt-0.5">{{ item.desc }}</div>
      </button>
    </div>
    <div :class="tailwindStyle.resultBox">{{ lastResult }}</div>
  </div>
</template>
