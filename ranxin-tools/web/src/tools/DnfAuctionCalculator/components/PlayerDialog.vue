<script setup lang="ts">
import { X } from "@lucide/vue";
import { ref, watch } from "vue";
import type { Player } from "../composables/usePlayers";

const props = defineProps<{
  player?: Player; // 编辑模式预填，新增模式不传
}>();

const emit = defineEmits<{
  submit: [{ nickname: string; notes: string | null }];
  cancel: [];
}>();

const nickname = ref("");
const notes = ref("");

// 监听 player 变化，编辑模式预填
watch(
  () => props.player,
  (p) => {
    if (p) {
      nickname.value = p.nickname;
      notes.value = p.notes ?? "";
    } else {
      nickname.value = "";
      notes.value = "";
    }
  },
  { immediate: true },
);

// 提交校验：昵称为空不提交
function handleSubmit() {
  const trimmed = nickname.value.trim();
  if (!trimmed) return; // 昵称为空不提交
  emit("submit", {
    nickname: trimmed,
    notes: notes.value.trim() || null,
  });
}
</script>

<template>
  <div
    class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
    role="dialog"
    aria-modal="true"
    aria-label="玩家编辑"
    @click.self="emit('cancel')"
    @keydown.escape="emit('cancel')"
  >
    <div
      class="w-full max-w-md bg-white/80 dark:bg-[#12132b]/80 backdrop-blur-2xl rounded-2xl border border-white/40 dark:border-white/10 shadow-xl overflow-hidden"
    >
      <!-- 标题栏 -->
      <div
        class="px-5 py-4 flex items-center justify-between border-b border-white/30 dark:border-white/5"
      >
        <h3 class="text-base font-bold text-gray-900 dark:text-gray-100">
          {{ props.player ? "编辑玩家" : "新增玩家" }}
        </h3>
        <button
          type="button"
          @click="emit('cancel')"
          class="p-1 rounded-md text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 hover:bg-white/40 dark:hover:bg-black/20"
        >
          <X class="w-4 h-4" />
        </button>
      </div>
      <!-- 表单 -->
      <form @submit.prevent="handleSubmit" class="p-5 space-y-4">
        <div>
          <label
            for="player-nickname"
            class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2"
            >昵称 *</label
          >
          <input
            id="player-nickname"
            v-model="nickname"
            type="text"
            maxlength="50"
            placeholder="如：燃芯"
            class="w-full px-3 py-2 bg-white/60 dark:bg-black/20 border border-white/50 dark:border-white/10 rounded-lg text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          >
        </div>
        <div>
          <label
            for="player-notes"
            class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2"
            >备注</label
          >
          <textarea
            id="player-notes"
            v-model="notes"
            rows="3"
            placeholder="职业/账号/联系方式（可选）"
            class="w-full px-3 py-2 bg-white/60 dark:bg-black/20 border border-white/50 dark:border-white/10 rounded-lg text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40 resize-none"
          />
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <button
            type="button"
            @click="emit('cancel')"
            class="px-4 py-2 text-sm font-medium rounded-lg text-gray-600 dark:text-gray-300 hover:bg-white/40 dark:hover:bg-black/20 transition-colors"
          >
            取消
          </button>
          <button
            type="submit"
            :disabled="!nickname.trim()"
            class="px-4 py-2 text-sm font-medium rounded-lg bg-blue-500 text-white hover:bg-blue-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            保存
          </button>
        </div>
      </form>
    </div>
  </div>
</template>
