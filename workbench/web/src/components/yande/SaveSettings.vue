<script setup lang="ts">
import { FolderOpen, X } from "@lucide/vue";
import { useEventListener } from "@vueuse/core";
import { computed, inject, onMounted, type Ref, ref } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import { defaultSaveOptions, imageName, type SaveOptions } from "@/lib/yandeSave";

const props = defineProps<{
  folder?: string;
  folderError?: boolean;
  canPick: boolean;
  logs: { time: string; text: string; failed: boolean }[];
}>();
const settings = defineModel<SaveOptions>({ required: true });
const emit = defineEmits<{ close: []; pick: []; useDownloads: []; clear: [] }>();
const active = inject<Ref<boolean>>("v5WindowActive", ref(true));
const panel = ref<HTMLElement>();
const preview = computed(() => {
  const opts = settings.value;
  try {
    const name = imageName(
      { id: 1274103, url: "https://files.yande.re/image/yande.re%201274103%20landscape.jpg" },
      opts,
    );
    return `${name}.${{ jpeg: "jpg", original: "jpg", webp: "webp", png: "png" }[opts.format]}`;
  } catch {
    return "正则表达式或标志无效";
  }
});
onMounted(() => panel.value?.focus());
useEventListener(window, "keydown", (e) => {
  if (active.value && e.key === "Escape") {
    e.preventDefault();
    emit("close");
  }
});
</script>
<template>
  <div
    class="absolute inset-0 z-20 flex justify-end bg-black/25"
    @pointerdown.self="emit('close')"
    role="presentation"
  >
    <aside
      ref="panel"
      tabindex="-1"
      role="dialog"
      aria-modal="true"
      aria-label="快捷保存设置"
      class="flex h-full w-[440px] max-w-full flex-col bg-surface text-sm shadow-xl outline-none"
    >
      <header class="flex items-center justify-between border-b border-line px-4 py-2">
        <h2 class="font-semibold">快捷保存</h2>
        <AppButton size="sm" variant="ghost" icon-label="关闭保存设置" @click="emit('close')"
          ><X :size="16" /></AppButton
        >
      </header>
      <div class="options min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-5">
        <section>
          <h3>保存位置</h3>
          <div v-if="props.canPick" class="flex items-center gap-2">
            <FolderOpen :size="16" class="shrink-0 text-accent" /><span
              class="min-w-0 flex-1 truncate"
              >{{
                props.folderError
                  ? "目录设置读取失败"
                  : props.folder === undefined
                    ? "系统下载目录"
                    : props.folder || "已选择文件夹"
              }}</span
            >
            <AppButton size="sm" @click="emit('pick')">{{
              folder !== undefined ? "更换文件夹" : "自定义文件夹"
            }}</AppButton>
          </div>
          <p v-else>
            {{ props.folder ? "当前窗口不支持重新选择自定义文件夹" : "保存到系统下载目录" }}
          </p>
          <AppButton
            v-if="props.folder !== undefined || props.folderError"
            size="sm"
            @click="emit('useDownloads')"
            >使用系统下载目录</AppButton
          >
          <label class="flex items-center gap-2"
            >快捷保存
            <select v-model="settings.shortcut" class="ml-auto">
              <option>Alt</option>
              <option>Shift</option>
              <option>Control</option>
            </select>
            + 鼠标左键
          </label>
          <p>
            点击缩略图、预览图或原图时保存当前版本。也可悬停后按 Alt + Shift + S。同名文件自动编号。
          </p>
        </section>
        <section>
          <h3>图片处理</h3>
          <label class="flex items-center justify-between"
            >保存格式
            <select v-model="settings.format">
              <option value="original">保持原格式</option>
              <option value="webp">WebP</option>
              <option value="jpeg">JPEG</option>
              <option value="png">PNG</option>
            </select>
          </label>
          <label
            v-if="settings.format === 'webp' || settings.format === 'jpeg'"
            class="flex items-center gap-3"
            >质量
            <input
              v-model.number="settings.quality"
              class="min-w-0 flex-1 accent-accent"
              type="range"
              min="0"
              max="100"
            >{{ settings.quality }}%
          </label>
          <template v-if="settings.format !== 'original'">
            <label class="flex items-center gap-2"
              ><input
                v-model="settings.keepSmaller"
                type="checkbox"
                class="accent-accent"
              >转换后体积更大时保留原格式</label
            >
            <p>转换动画只保留首帧。转为 JPEG 时透明背景填充白色。</p>
          </template>
        </section>
        <section>
          <div class="flex items-center justify-between">
            <h3>文件命名</h3>
            <AppButton
              size="sm"
              variant="ghost"
              @click="settings.pattern = defaultSaveOptions.pattern"
              >简洁命名</AppButton
            >
          </div>
          <input v-model="settings.pattern" type="text" maxlength="200" aria-label="命名模板">
          <p>
            {{ "{YYYY} {MM} {DD}" }} 年月日 · {{ "{hh} {mm} {ss}" }} 时分秒<br>
            {{ "{name}" }} 原名（可能含完整标签） · {{ "{id}" }} 作品编号 · {{ "{domain}" }} 站点
          </p>
          <details>
            <summary class="cursor-pointer">原文件名正则替换</summary>
            <label
              >匹配表达式<input
                v-model="settings.regex"
                type="text"
                maxlength="150"
                placeholder="例如 _small$"
              ></label
            >
            <label
              >替换为<input
                v-model="settings.replacement"
                type="text"
                maxlength="120"
                placeholder="留空删除，可用 $1"
              ></label
            >
            <label
              >标志<input
                v-model="settings.flags"
                type="text"
                maxlength="8"
                placeholder="例如 gi"
              ></label
            >
          </details>
          <p class="break-all">示例 · {{ preview }}</p>
        </section>
        <section>
          <div class="flex items-center justify-between">
            <h3>最近保存</h3>
            <AppButton v-if="logs.length" size="sm" variant="ghost" @click="emit('clear')"
              >清空记录</AppButton
            >
          </div>
          <p v-if="!logs.length">暂无记录</p>
          <div
            v-for="(log, i) in logs"
            :key="i"
            class="break-all text-xs"
            :class="log.failed ? 'text-ochre' : 'text-ink'"
          >
            {{ log.text }}
            <p>{{ log.time }}</p>
          </div>
        </section>
      </div>
    </aside>
  </div>
</template>
<style scoped>
.options section {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  padding: 16px 0;
  border-bottom: 1px solid var(--color-line);
}
h3 {
  font-weight: 600;
}
p {
  font-size: 12px;
  color: var(--color-ink-soft);
  line-height: 1.65;
}
select,
input[type="text"] {
  min-width: 0;
  max-width: 100%;
  padding: 6px 9px;
  background: var(--color-paper);
  border: 1px solid var(--color-line);
  border-radius: 8px;
}
details label {
  display: grid;
  gap: 4px;
  font-size: 12px;
  margin-top: 8px;
}
</style>
