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
    class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/30 backdrop-blur-md"
    role="dialog"
    aria-modal="true"
    aria-label="玩家编辑"
    @click.self="emit('cancel')"
    @keydown.escape="emit('cancel')"
  >
    <div class="w-full max-w-md dialog-box overflow-hidden">
      <!-- 标题栏 -->
      <div class="px-5 py-4 flex items-center justify-between border-b border-gold-line">
        <h3 class="text-base font-bold font-serif text-ink">
          {{ props.player ? "编辑玩家" : "新增玩家" }}
        </h3>
        <button
          type="button"
          @click="emit('cancel')"
          class="p-1 rounded-[2px] text-ink-mute hover:text-ink hover:bg-ink/[0.04]"
        >
          <X class="w-4 h-4" />
        </button>
      </div>
      <!-- 表单 -->
      <form @submit.prevent="handleSubmit" class="p-5 space-y-4">
        <div>
          <label for="player-nickname" class="block text-sm font-medium text-ink-dim mb-2"
            >昵称 *</label
          >
          <input
            id="player-nickname"
            v-model="nickname"
            type="text"
            maxlength="50"
            placeholder="如：燃芯"
            class="w-full px-3 py-2 bg-white/70 border border-gold-line rounded-[2px] text-ink focus:outline-none focus:ring-2 focus:ring-gold/25"
          >
        </div>
        <div>
          <label for="player-notes" class="block text-sm font-medium text-ink-dim mb-2">备注</label>
          <textarea
            id="player-notes"
            v-model="notes"
            rows="3"
            placeholder="职业/账号/联系方式（可选）"
            class="w-full px-3 py-2 bg-white/70 border border-gold-line rounded-[2px] text-ink focus:outline-none focus:ring-2 focus:ring-gold/25 resize-none"
          />
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <button
            type="button"
            @click="emit('cancel')"
            class="px-4 py-2 text-sm font-medium rounded-[2px] text-ink-dim hover:bg-ink/[0.04] transition-colors"
          >
            取消
          </button>
          <button
            type="submit"
            :disabled="!nickname.trim()"
            class="px-4 py-2 text-sm font-medium rounded-[2px] bg-gold text-white hover:bg-gold/85 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            保存
          </button>
        </div>
      </form>
    </div>
  </div>
</template>
