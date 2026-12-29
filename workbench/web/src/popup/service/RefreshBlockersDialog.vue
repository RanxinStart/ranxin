<script setup lang="ts">
import { AlertTriangle } from "@lucide/vue";
import { usePopupAll } from "@stardev/fn-component-gen";
import {
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from "reka-ui";
import AppButton from "@/components/base/AppButton.vue";
import type { RestartBlockers } from "@/lib/restartServices";

const props = defineProps<{ blockers: RestartBlockers }>();
const { visible, close, confirm } = usePopupAll();
const canStop = props.blockers.services.length > 0 && !props.blockers.legacyModels.length;
</script>

<template>
  <DialogRoot :open="visible" @update:open="!$event && close('cancel')">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-[1400] bg-black/40 backdrop-blur-sm" />
      <DialogContent
        data-refresh-blockers
        class="fixed top-1/2 left-1/2 z-[1401] flex max-h-[calc(100%-2rem)] w-[min(28rem,calc(100%-2rem))] -translate-1/2 flex-col overflow-hidden rounded-2xl border border-line bg-surface p-5 text-ink shadow-2xl outline-none"
        @interact-outside.prevent
      >
        <div class="flex items-start gap-3">
          <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-ochre/12 text-ochre">
            <AlertTriangle :size="20" aria-hidden="true" />
          </span>
          <div class="min-w-0">
            <DialogTitle class="text-base font-semibold">有运行中的活动阻止重启</DialogTitle>
            <DialogDescription class="mt-1 text-xs leading-5 text-ink-soft">
              {{
                canStop
                  ? "关闭下列工作台托管服务后重启后端并刷新界面。服务会停止，正在使用它们的任务可能中断；其他执行中的脚本或写操作仍会阻止重启。"
                  : "请等待执行中的脚本、下载、文件传输或写操作结束，或手动停止对应服务后再刷新。"
              }}
            </DialogDescription>
          </div>
        </div>
        <ul
          v-if="blockers.services.length || blockers.legacyModels.length"
          class="mt-4 max-h-52 overflow-auto rounded-xl bg-paper/60 px-3 py-2 text-sm"
        >
          <li
            v-for="service in blockers.services"
            :key="service.instance"
            class="flex items-center justify-between gap-3 py-1.5"
          >
            <span class="min-w-0 break-words">{{ service.name }}</span>
            <span class="shrink-0 text-[11px] text-ink-soft">{{
              service.kind === "model" ? "本地模型" : "托管服务"
            }}</span>
          </li>
          <li v-for="name in blockers.legacyModels" :key="name" class="py-1.5">
            {{ name }} <span class="text-[11px] text-ink-soft">需手动停止旧版服务</span>
          </li>
        </ul>
        <div class="mt-5 flex justify-end gap-2">
          <AppButton variant="secondary" @click="close('cancel')">{{
            canStop ? "取消" : "关闭"
          }}</AppButton>
          <AppButton v-if="canStop" variant="danger" data-stop-and-restart @click="confirm(true)"
            >关闭服务并重启</AppButton
          >
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
