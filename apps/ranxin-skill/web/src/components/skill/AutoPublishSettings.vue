<script setup lang="ts">
import { Zap } from "@lucide/vue";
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
  <section class="surface-panel px-5 py-4" aria-label="发布设置">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-start gap-3">
        <span class="grid size-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">
          <Zap :size="17" />
        </span>
        <div>
          <h2 class="text-sm font-semibold">自动发布新草稿</h2>
          <p class="mt-1 text-xs text-muted">
            全局生效，仅作用于之后产生的新草稿；开启前需要二次确认并写入审计。
          </p>
        </div>
      </div>

      <button
        v-if="enabled !== undefined"
        type="button"
        role="switch"
        aria-label="自动发布新草稿"
        :aria-checked="enabled"
        :disabled="busy"
        class="inline-flex items-center gap-2.5 rounded-full border px-2 py-1 text-xs font-medium transition-colors"
        :class="
          enabled ? 'border-good/30 bg-good-soft text-good' : 'border-line bg-soft text-muted'
        "
        @click="toggle"
      >
        <span class="px-1">{{ enabled ? "已启用" : "已关闭" }}</span>
        <span class="relative h-5 w-9 rounded-full" :class="enabled ? 'bg-good' : 'bg-line'">
          <span
            class="absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform duration-150"
            :class="{ 'translate-x-4': enabled }"
          />
        </span>
      </button>

      <button
        v-else-if="error"
        type="button"
        class="rounded-lg border border-line px-3 py-1.5 text-xs hover:bg-soft"
        :disabled="busy"
        @click="load"
      >
        重试
      </button>
      <p v-else role="status" class="text-xs text-muted">正在读取设置…</p>
    </div>
    <p v-if="error" role="alert" class="mt-2 text-xs text-bad">{{ error }}</p>
  </section>
</template>
