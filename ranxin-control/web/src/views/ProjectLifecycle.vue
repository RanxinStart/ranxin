<script setup lang="ts">
import PageHeading from "@/components/base/PageHeading.vue";
import LifecycleEventList from "@/components/lifecycle/LifecycleEventList.vue";
import ProjectLifecyclePanel from "@/components/lifecycle/ProjectLifecyclePanel.vue";
import { useLifecycle } from "@/composables/useLifecycle";
import ConfirmDialog from "@/popup/base/ConfirmDialog.vue";

const model = useLifecycle();
const { acting, error, success, actionDialogOpen, actionMessage, actionConfirmText, runAction } =
  model;
</script>

<template>
  <div>
    <PageHeading />
    <!-- 全局提示 -->
    <div
      v-if="error"
      class="mb-4 p-4 rounded-lg bg-rx-danger-muted text-rx-danger border border-rx-danger/30"
    >
      {{ error }}
    </div>
    <div
      v-if="success"
      class="mb-4 p-4 rounded-lg bg-rx-success-muted text-rx-success border border-rx-success/30"
    >
      {{ success }}
    </div>

    <div class="flex flex-col lg:flex-row gap-6">
      <!-- 左侧面板 -->
      <ProjectLifecyclePanel :model="model" />

      <!-- 右侧面板：操作事件 -->
      <LifecycleEventList :model="model" />
    </div>

    <ConfirmDialog
      v-model="actionDialogOpen"
      title="生命周期操作"
      :message="actionMessage"
      :confirm-text="actionConfirmText"
      :loading="acting"
      @confirm="runAction"
    />
  </div>
</template>
