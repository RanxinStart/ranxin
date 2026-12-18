<script setup lang="ts">
import { AlertTriangle } from "@lucide/vue";
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from "reka-ui";
import AppButton from "@/components/base/AppButton.vue";
import type { ProjectSummary } from "@/types/workbench";

defineProps<{
  open: boolean;
  projects: readonly ProjectSummary[];
  busy: boolean;
}>();
defineEmits<{ cancel: []; confirm: [] }>();
</script>

<template>
  <DialogRoot :open="open" @update:open="!$event && $emit('cancel')">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-[900] bg-slate-950/45 backdrop-blur-sm" />
      <DialogContent
        data-archive-delete-dialog
        class="fixed top-1/2 left-1/2 z-[901] flex w-[min(30rem,calc(100vw-24px))] -translate-1/2 flex-col rounded-2xl border border-line bg-surface p-5 text-ink shadow-2xl outline-none"
      >
        <div class="flex items-start gap-3">
          <span
            class="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-ochre/12 text-ochre"
          >
            <AlertTriangle :size="18" aria-hidden="true" />
          </span>
          <div class="min-w-0 flex-1">
            <DialogTitle class="text-base font-semibold">永久删除归档项目？</DialogTitle>
            <DialogDescription class="mt-1 text-xs leading-5 text-ink-soft">
              将删除下列项目的目录与登记，无法恢复。未选中或取消归档的项目不受影响。
            </DialogDescription>
          </div>
        </div>
        <ul class="mt-3 max-h-52 overflow-auto rounded-lg bg-paper/60 px-3 py-2 text-sm">
          <li v-for="project in projects" :key="project.id" class="truncate py-0.5">
            {{ project.title }}
            <span class="ml-1 font-mono text-[10px] text-ink-soft">{{ project.id }}</span>
          </li>
        </ul>
        <div class="mt-5 flex justify-end gap-2">
          <DialogClose as-child>
            <AppButton variant="secondary" :disabled="busy">取消</AppButton>
          </DialogClose>
          <AppButton
            variant="danger"
            :busy="busy"
            data-archive-delete-confirm
            @click="$emit('confirm')"
          >
            删除 {{ projects.length }} 项
          </AppButton>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
