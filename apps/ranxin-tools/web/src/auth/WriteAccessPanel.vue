<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from "vue";
import ConfigHubLogin from "@/tools/ConfigHub/ConfigHubLogin.vue";
import {
  manualSaveNeeded,
  saveWorkspaceExplicitly,
} from "@/tools/PromptComposer/composables/useComposerWorkspace";
import { dismissWriteLogin, isAuthenticated, requestWriteLogin, writeLoginOpen } from "./useAuth";

const dialog = ref<HTMLDialogElement>();
const noticeHidden = ref(false);
watch(manualSaveNeeded, () => {
  noticeHidden.value = false;
});
watch(writeLoginOpen, async (open) => {
  await nextTick();
  if (open && !dialog.value?.open) dialog.value?.showModal();
  else if (!open && dialog.value?.open) dialog.value.close();
});
onBeforeUnmount(dismissWriteLogin);
</script>
<template>
  <aside
    v-if="manualSaveNeeded && !noticeHidden"
    role="status"
    class="fixed bottom-4 left-3 z-[150] flex max-w-[95vw] flex-wrap items-center gap-2 rounded-xl border border-gold-line bg-paper-soft px-3 py-2 text-xs text-ink shadow-glass"
  >
    <span>构建台更改仅在本页，尚未同步。</span>
    <button
      type="button"
      v-if="!isAuthenticated"
      class="font-semibold underline"
      @click="requestWriteLogin"
    >
      登录
    </button>
    <button type="button" v-else class="font-semibold underline" @click="saveWorkspaceExplicitly">
      保存本页更改
    </button>
    <button type="button" aria-label="暂时收起提示" @click="noticeHidden = true">收起</button>
  </aside>
  <button
    type="button"
    v-if="manualSaveNeeded && noticeHidden"
    class="fixed bottom-4 left-3 z-[150] rounded-lg bg-paper-soft px-2 py-1 text-xs text-ink shadow-glass"
    @click="noticeHidden = false"
  >
    构建台待保存
  </button>
  <dialog
    ref="dialog"
    aria-label="登录后修改共享数据"
    class="m-auto max-h-[92dvh] max-w-[94vw] overflow-y-auto rounded-2xl border-0 bg-transparent p-0 shadow-2xl backdrop:bg-black/40"
    @cancel="dismissWriteLogin"
    @close="dismissWriteLogin"
  >
    <div v-if="writeLoginOpen" class="relative">
      <ConfigHubLogin
        title="登录后保存"
        description="查看和本地计算无需登录。登录后请重新执行操作，不会自动写入。"
        compact
      />
      <button
        type="button"
        class="absolute top-3 right-4 rounded-lg bg-white/90 px-2 py-1 text-xs text-slate-700"
        @click="dismissWriteLogin"
      >
        取消
      </button>
    </div>
  </dialog>
</template>
