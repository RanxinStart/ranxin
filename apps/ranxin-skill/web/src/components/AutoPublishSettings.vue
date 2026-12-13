<script setup lang="ts">
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { onBeforeUnmount, onMounted, ref } from "vue";
import { getAutoPublish, message, updateAutoPublish } from "@/api";
import ConfirmSkillAction from "@/popup/skill/ConfirmSkillAction.vue";

const enabled = ref<boolean>();
const busy = ref(false);
const error = ref("");
const lifetime = new AbortController();
onBeforeUnmount(() => lifetime.abort());

async function load() {
  busy.value = true;
  error.value = "";
  try {
    enabled.value = (await getAutoPublish()).auto_publish;
  } catch (reason) {
    error.value = message(reason);
  } finally {
    busy.value = false;
  }
}

async function toggle() {
  if (enabled.value === undefined || busy.value) return;
  const next = !enabled.value;
  busy.value = true;
  error.value = "";
  try {
    if (next) {
      const confirmed = await useFunctionComponent({
        component: ConfirmSkillAction,
        props: {
          title: "启用自动发布",
          detail:
            "启用后，所有管理员通过网页、HTTP API 或批量导入提交的新草稿，都将在校验通过后自动发布为默认版本。已有草稿仍需手动发布。",
          confirmText: "启用自动发布",
          signal: lifetime.signal,
        },
      });
      if (confirmed !== true || lifetime.signal.aborted) return;
    }
    enabled.value = (await updateAutoPublish(next)).auto_publish;
  } catch (reason) {
    if (reason !== "cancel" && reason !== "back") error.value = message(reason);
  } finally {
    busy.value = false;
  }
}

onMounted(load);
</script>

<template>
  <section
    class="grid gap-2 rounded-3xl border-2 border-line bg-candy-mint p-4"
    aria-label="发布设置"
  >
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="font-semibold">自动发布新草稿</h2>
        <p class="mt-1 text-sm text-copy">
          适用于所有文件夹。启用后，新版本通过校验即成为默认版本。
        </p>
      </div>
      <button
        v-if="enabled !== undefined"
        type="button"
        role="switch"
        aria-label="自动发布新草稿"
        :aria-checked="enabled"
        :disabled="busy"
        class="rounded-full border border-line bg-cream px-3 py-2 text-sm font-medium"
        :class="{ 'bg-leaf text-moss': enabled }"
        @click="toggle"
      >
        {{ enabled ? "已启用" : "已关闭" }}
      </button>
      <button
        v-else-if="error"
        type="button"
        class="rounded-full border border-line bg-cream px-3 py-2 text-sm"
        :disabled="busy"
        @click="load"
      >
        重试
      </button>
      <p v-else role="status" class="text-sm text-copy">正在读取设置…</p>
    </div>
    <p v-if="error" role="alert" class="text-sm text-warn">{{ error }}</p>
  </section>
</template>
