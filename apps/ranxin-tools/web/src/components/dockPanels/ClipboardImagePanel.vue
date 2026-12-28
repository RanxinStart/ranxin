<script setup lang="ts">
import { Clipboard, ImageDown, Trash2, X } from "@lucide/vue";
import { ref } from "vue";
import { TRAY_DRAG_MIME, useClipboardTray } from "@/composables/useClipboardTray";

const { items, removeItem, clear, readClipboardImages, addItem, loading, storageError, refresh } =
  useClipboardTray();

const reading = ref(false);
const readError = ref("");

async function pasteFromClipboard() {
  readError.value = "";
  reading.value = true;
  try {
    const files = await readClipboardImages();
    if (files.length === 0) {
      readError.value = "剪切板里没有图片";
      return;
    }
    for (const f of files) await addItem(f);
  } catch (e) {
    const msg = (e as { message?: string } | null)?.message;
    readError.value = msg || "读取剪切板失败（需 HTTPS / localhost 且授权）";
  } finally {
    reading.value = false;
  }
}

/** 拖拽出库：把 item id 写入自定义 MIME，目标 drop 时回查单例 */
function onDragStart(e: DragEvent, id: string) {
  if (!e.dataTransfer) return;
  e.dataTransfer.setData(TRAY_DRAG_MIME, id);
  e.dataTransfer.effectAllowed = "copy";
  // 部分浏览器拖拽无自定义 MIME 时不显示禁止图标，加个 text/plain 兜底
  e.dataTransfer.setData("text/plain", id);
}

function clearImages() {
  void clear().catch(() => {});
}

function removeImage(id: string) {
  void removeItem(id).catch(() => {});
}

function retryStorage() {
  void refresh().catch(() => {});
}

function formatTime(ts: number) {
  const d = new Date(ts);
  return d.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}
</script>

<template>
  <div class="flex flex-col h-full">
    <!-- 顶部操作栏 -->
    <div class="shrink-0 px-3 py-2.5 border-b border-gold-line flex items-center gap-2">
      <button
        type="button"
        @click="pasteFromClipboard"
        :disabled="reading"
        class="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-sky/10 text-sky hover:bg-sky/20 rounded-[3px] transition-colors disabled:opacity-50"
      >
        <div
          v-if="reading"
          class="animate-spin rounded-full h-3 w-3 border-2 border-sky/30 border-t-sky"
        />
        <Clipboard v-else class="w-3.5 h-3.5" />
        {{ reading ? "读取中" : "粘贴剪切板" }}
      </button>
      <button
        v-if="items.length"
        type="button"
        @click="clearImages"
        class="p-1.5 text-ink-mute hover:text-rose-700 hover:bg-rose-500/10 rounded-[2px] transition-colors"
        title="清空"
      >
        <Trash2 class="w-3.5 h-3.5" />
      </button>
    </div>

    <!-- 错误提示 -->
    <div v-if="readError" class="shrink-0 px-3 py-1.5 text-[10px] text-rose-700 bg-rose-500/10">
      {{ readError }}
    </div>

    <!-- 本地存储状态 -->
    <div class="shrink-0 px-3 py-1.5 text-[10px] text-ink-mute border-b border-gold-line">
      仅保存在当前浏览器 · 不上传服务器
      <span v-if="loading"> · 正在读取</span>
    </div>
    <div
      v-if="storageError"
      role="alert"
      class="shrink-0 flex items-center gap-2 px-3 py-1.5 text-[10px] text-rose-700 bg-rose-500/10"
    >
      <span class="flex-1">{{ storageError }}</span>
      <button type="button" class="underline" @click="retryStorage">重试</button>
    </div>

    <!-- 列表区 -->
    <div class="flex-1 overflow-y-auto custom-scrollbar p-3">
      <div
        v-if="items.length === 0"
        class="h-full flex flex-col items-center justify-center text-ink-mute gap-2 px-4 text-center"
      >
        <ImageDown class="w-8 h-8 opacity-40" />
        <p class="text-xs">{{ loading ? "正在读取本地图片" : "暂无图片" }}</p>
        <p class="text-[10px] leading-relaxed opacity-70">
          按
          <kbd class="px-1 py-0.5 bg-ink/[0.05] rounded-[2px] text-[9px]">Ctrl+V</kbd>
          粘贴截图<br>
          或点击上方按钮读取剪切板
        </p>
      </div>

      <div v-else class="grid grid-cols-2 gap-2">
        <figure
          v-for="item in items"
          :key="item.id"
          draggable="true"
          @dragstart="onDragStart($event, item.id)"
          class="group relative aspect-square rounded-[3px] overflow-hidden border border-gold-line cursor-grab active:cursor-grabbing hover:ring-2 hover:ring-sky/40 transition-all"
          :class="item.used ? 'opacity-60' : ''"
          :title="`拖拽到上传区 · ${item.file.name}`"
        >
          <img :src="item.url" alt="" class="w-full h-full object-cover pointer-events-none">

          <!-- 顶部时间 + 已用标记 -->
          <div
            class="absolute top-0 left-0 right-0 px-1.5 py-0.5 bg-gradient-to-b from-black/60 to-transparent flex items-center justify-between"
          >
            <span class="text-[9px] text-white/90 font-mono">{{ formatTime(item.addedAt) }}</span>
            <span
              v-if="item.used"
              class="text-[8px] text-emerald-700 bg-emerald-500/15 px-1 rounded-[2px]"
              >已用</span
            >
          </div>

          <!-- 删除按钮 -->
          <button
            type="button"
            @click.stop="removeImage(item.id)"
            class="absolute top-1 right-1 p-1 bg-rose-600 hover:bg-rose-700 rounded-[2px] text-white opacity-0 group-hover:opacity-100 transition-opacity"
            title="移除"
          >
            <X class="w-2.5 h-2.5" />
          </button>

          <!-- 拖拽提示遮罩 -->
          <div
            class="absolute inset-0 bg-ink/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none"
          >
            <span class="text-[9px] text-white font-semibold tracking-wide">拖拽上传 →</span>
          </div>
        </figure>
      </div>

      <!-- 底部提示 -->
      <p v-if="items.length" class="mt-3 text-[10px] text-ink-mute text-center leading-relaxed">
        拖拽缩略图到图片上传区即可使用；清除站点数据会删除本地图片。
      </p>
    </div>
  </div>
</template>

<style scoped>
.custom-scrollbar::-webkit-scrollbar {
  width: 5px;
}
.custom-scrollbar::-webkit-scrollbar-track {
  background: transparent;
}
.custom-scrollbar::-webkit-scrollbar-thumb {
  background: rgba(156, 163, 175, 0.4);
  border-radius: 10px;
}
.custom-scrollbar::-webkit-scrollbar-thumb:hover {
  background: rgba(107, 114, 128, 0.6);
}
</style>
