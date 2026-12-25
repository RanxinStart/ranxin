<script setup lang="ts">
import { Check, ChevronDown, Copy, Download, MoreHorizontal, X } from "@lucide/vue";
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from "reka-ui";
import { ref } from "vue";
import { releaseDownloadUrl } from "@/api";
import type { ReleaseDto } from "@/types/skill";

defineProps<{
  selected: string;
  versions: ReleaseDto[];
  version: string;
  visibleRelease: ReleaseDto | undefined;
  publisher: boolean;
  busy: boolean;
  isCopied: boolean;
}>();
const emit = defineEmits<{
  "update:version": [version: string];
  close: [];
  copy: [release: ReleaseDto];
  activate: [release: ReleaseDto];
  archive: [name: string];
}>();
const manageOpen = ref(false);
</script>

<template>
  <header class="shrink-0 border-b border-line bg-surface px-5 pt-5 pb-4 sm:px-7">
    <div class="flex items-start justify-between gap-4">
      <div class="min-w-0">
        <div class="flex items-center gap-2 text-xs text-muted">
          <span class="font-mono tracking-wider uppercase">Skill Inspector</span>
          <span class="text-line">/</span>
          <span class="text-accent">详情工作台</span>
        </div>
        <h2
          id="skill-versions-title"
          tabindex="-1"
          class="mt-1.5 font-mono text-xl leading-7 font-semibold break-all text-ink focus:outline-none sm:text-2xl"
        >
          {{ selected }}
        </h2>
      </div>
      <button
        type="button"
        class="grid size-9 shrink-0 place-items-center rounded-lg border border-line text-muted transition-colors hover:bg-soft hover:text-ink"
        aria-label="关闭技能详情"
        @click="emit('close')"
      >
        <X :size="18" />
      </button>
    </div>

    <div class="mt-4 flex flex-wrap items-center gap-2">
      <label
        class="inline-flex items-center gap-1.5 rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-muted"
      >
        版本
        <select
          :value="version"
          class="bg-transparent font-mono font-medium text-ink focus:outline-none"
          aria-label="查看历史版本"
          @change="emit('update:version', ($event.target as HTMLSelectElement).value)"
        >
          <option v-for="release in versions" :key="release.version" :value="release.version">
            v{{ release.version }}{{ release.active ? "（默认）" : "" }}
          </option>
        </select>
      </label>

      <button
        v-if="visibleRelease"
        type="button"
        class="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all duration-150"
        :class="isCopied ? 'bg-good-soft text-good ring-1 ring-good/25' : 'btn-primary'"
        @click="emit('copy', visibleRelease)"
      >
        <Check v-if="isCopied" :size="14" />
        <Copy v-else :size="14" />
        {{ isCopied ? "已复制使用指令" : "Copy 使用此技能" }}
      </button>

      <a
        v-if="visibleRelease"
        :href="releaseDownloadUrl(visibleRelease)"
        class="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink transition-colors hover:border-accent/35 hover:text-accent"
        download
      >
        <Download :size="13" />
        下载 .skill
      </a>

      <PopoverRoot v-if="publisher" v-model:open="manageOpen">
        <PopoverTrigger
          class="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-muted hover:bg-soft hover:text-ink"
        >
          <MoreHorizontal :size="14" />
          管理
          <ChevronDown :size="12" />
        </PopoverTrigger>
        <PopoverPortal>
          <PopoverContent
            :side-offset="6"
            align="end"
            class="z-[60] grid w-44 gap-1 rounded-xl border border-line bg-surface p-1.5 text-xs shadow-xl"
          >
            <button
              v-if="visibleRelease && !visibleRelease.active"
              type="button"
              class="rounded-lg px-2.5 py-2 text-left font-medium text-ink hover:bg-soft"
              :disabled="busy"
              @click="
                manageOpen = false;
                emit('activate', visibleRelease);
              "
            >
              设为默认版本
            </button>
            <button
              type="button"
              class="rounded-lg px-2.5 py-2 text-left font-medium text-bad hover:bg-bad-soft"
              :disabled="busy"
              @click="
                manageOpen = false;
                emit('archive', selected);
              "
            >
              归档整个技能
            </button>
          </PopoverContent>
        </PopoverPortal>
      </PopoverRoot>
    </div>
  </header>
</template>
