<script setup lang="ts">
import { Upload } from "@lucide/vue";
import type { GitPushResult, GitPushState } from "@shared/git-push";
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { computed, markRaw, onUnmounted, ref, watch } from "vue";
import { errorMessage } from "@/api";
import { gitPushState, pushGit } from "@/apiWorkspace";
import AppButton from "@/components/base/AppButton.vue";
import { useWindowView } from "@/composables/windowView";
import ServiceConfirmDialog from "@/popup/service/ServiceConfirmDialog.vue";

const props = defineProps<{ refreshed: string }>();
const state = ref<GitPushState>();
const pending = ref(false);
const opening = ref(false);
const error = ref("");
const results = ref<GitPushResult[]>([]);
const active = ref<string | null>();
const viewId = useWindowView();
const life = new AbortController();
const disabled = computed(
  () =>
    pending.value ||
    opening.value ||
    !state.value?.branch ||
    !state.value.commit ||
    state.value.busy,
);
let sequence = 0;
async function refresh() {
  const id = ++sequence;
  try {
    const value = await gitPushState();
    if (id === sequence && !life.signal.aborted) {
      state.value = value;
      error.value = "";
    }
  } catch (e) {
    if (id === sequence) {
      state.value = undefined;
      error.value = errorMessage(e);
    }
  }
}
watch(() => props.refreshed, refresh, { immediate: true });
onUnmounted(() => life.abort());
async function push(remote: string | null) {
  if (disabled.value || !state.value) return;
  const snapshot = state.value;
  const names = remote === null ? snapshot.remotes.map((row) => row.name) : [remote];
  if (!names.length) return;
  opening.value = true;
  try {
    const approved = await useFunctionComponent({
      viewId: viewId ?? "default",
      component: markRaw(ServiceConfirmDialog),
      props: {
        title: remote === null ? "推送到全部远端？" : "推送到 " + remote + "？",
        description:
          "将当前仓库已提交的分支内容推送到同名远端分支，不限上方项目筛选；不会提交未保存的改动或强制推送。",
        lines: [
          "分支：" + snapshot.branch + " · " + snapshot.commit?.slice(0, 8),
          ...names.map((name) => "远端：" + name),
        ],
        confirmText: "确认推送",
      },
    });
    if (approved !== true || life.signal.aborted) return;
    pending.value = true;
    active.value = remote;
    error.value = "";
    results.value = [];
    results.value = (await pushGit(snapshot.revision, remote)).results;
    if (!life.signal.aborted) await refresh();
  } catch (e) {
    if (!life.signal.aborted && e !== "cancel" && e !== "back") error.value = errorMessage(e);
  } finally {
    pending.value = false;
    opening.value = false;
    active.value = undefined;
  }
}
</script>
<template>
  <div class="flex min-w-0 flex-col gap-1">
    <fieldset class="flex min-w-0 flex-wrap items-center gap-1.5" aria-label="Git 推送">
      <span class="text-xs text-ink-soft" v-if="state?.branch">推送 {{ state.branch }}</span>
      <AppButton
        v-for="remote in state?.remotes ?? []"
        :key="remote.name"
        size="sm"
        :disabled="disabled || !remote.available"
        :busy="pending && active === remote.name"
        @click="push(remote.name)"
      >
        <Upload :size="13" />{{ remote.name }}
      </AppButton>
      <AppButton
        v-if="state?.remotes.length"
        size="sm"
        variant="primary"
        :disabled="disabled || !state.remotes.some((remote) => remote.available)"
        :busy="pending && active === null"
        @click="push(null)"
      >
        <Upload :size="13" />一键推送全部
      </AppButton>
      <span v-if="state && !state.remotes.length" class="text-xs text-ink-soft">未配置远端</span>
      <span v-else-if="state && !state.branch" class="text-xs text-ink-soft"
        >当前未处于本地分支</span
      >
      <span v-if="state?.busy && !pending" class="text-xs text-ink-soft">其他推送执行中</span>
    </fieldset>
    <p v-if="error" role="alert" class="break-words text-xs text-ochre">{{ error }}</p>
    <div v-if="results.length" role="status" class="flex flex-wrap gap-x-3 gap-y-1 text-xs">
      <span
        v-for="result in results"
        :key="result.remote"
        :class="result.status === 'success' ? 'text-emerald-600' : 'text-ochre'"
      >
        {{ result.remote }}：{{ result.message }}
      </span>
    </div>
  </div>
</template>
