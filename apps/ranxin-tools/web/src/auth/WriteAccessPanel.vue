<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from "vue";
import {
  manualSaveNeeded,
  saveWorkspaceExplicitly,
} from "@/tools/PromptComposer/composables/useComposerWorkspace";
import LoginDialogContent from "./LoginDialogContent.vue";
import { dismissWriteLogin, isAuthenticated, requestWriteLogin, writeLoginOpen } from "./useAuth";

const dialog = ref<HTMLDialogElement>();
const noticeHidden = ref(false);
watch(manualSaveNeeded, () => {
  noticeHidden.value = false;
});
watch(
  writeLoginOpen,
  (open) => {
    if (open && !dialog.value?.open) dialog.value?.showModal();
    else if (!open && dialog.value?.open) dialog.value.close();
  },
  { flush: "post" },
);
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
  <Teleport to="body">
    <dialog
      ref="dialog"
      aria-labelledby="tools-login-title"
      class="m-auto max-h-[92dvh] max-w-[94vw] overflow-y-auto rounded-2xl border-0 bg-transparent p-0 shadow-2xl backdrop:bg-black/40"
      @cancel.prevent="dismissWriteLogin"
    >
      <div v-if="writeLoginOpen" class="relative">
        <LoginDialogContent />
        <button
          type="button"
          class="absolute top-3 right-4 rounded-lg bg-paper-soft px-2 py-1 text-xs text-ink-dim"
          @click="dismissWriteLogin"
        >
          取消
        </button>
      </div>
    </dialog>
  </Teleport>
</template>
