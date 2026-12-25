<script setup lang="ts">
import { Layers, LogOut, Moon, ShieldCheck, Sun } from "@lucide/vue";
import { computed } from "vue";
import type { UserDto } from "@/types/skill";

const props = defineProps<{ user: UserDto; dark: boolean; signingOut: boolean }>();
const emit = defineEmits<{ toggleTheme: []; logout: [] }>();

const roleLabel = computed(
  () =>
    ({
      viewer: "只读用户",
      admin: "技能管理员",
      super_admin: "超级管理员",
    })[props.user.role],
);
const initial = computed(() => (props.user.sub.trim()[0] ?? "R").toUpperCase());
</script>

<template>
  <header class="sticky top-0 z-30 border-b border-line/80 bg-surface/80 backdrop-blur-xl">
    <div class="shell-container flex h-14 items-center justify-between gap-4">
      <div class="flex min-w-0 items-center gap-3">
        <span
          class="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-600 via-indigo-500 to-cyan-500 text-white shadow-[0_10px_24px_-10px_rgb(79_70_229/70%)]"
          aria-hidden="true"
        >
          <Layers :size="20" :stroke-width="2.1" />
        </span>
        <div class="min-w-0">
          <div class="flex items-center gap-2.5">
            <span class="truncate text-[17px] font-bold tracking-tight">Ranxin 技能库</span>
            <span
              class="hidden rounded-md bg-accent-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-accent sm:inline-block"
            >
              SKILL ATLAS
            </span>
          </div>
          <p class="hidden text-xs text-muted sm:block">可复用 Agent 技能的发布、发现与调用中心</p>
        </div>
      </div>

      <div class="flex items-center gap-2 sm:gap-3">
        <span
          class="hidden items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-xs text-muted xl:inline-flex"
          title="身份与权限由 ranxin-control 统一管理"
        >
          <ShieldCheck :size="13" class="text-good" />
          Control 统一认证
        </span>

        <button
          type="button"
          class="grid size-9 place-items-center rounded-xl border border-line bg-surface text-muted transition-colors duration-150 hover:border-accent/30 hover:bg-accent-soft hover:text-accent"
          :aria-label="dark ? '切换到浅色主题' : '切换到深色主题'"
          :title="dark ? '切换到浅色主题' : '切换到深色主题'"
          @click="emit('toggleTheme')"
        >
          <Sun v-if="dark" :size="17" />
          <Moon v-else :size="17" />
        </button>

        <div class="flex items-center gap-2.5 border-l border-line pl-3 sm:pl-4">
          <span
            class="grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-500/15 to-cyan-500/20 font-mono text-sm font-bold text-accent ring-1 ring-accent/20"
            aria-hidden="true"
          >
            {{ initial }}
          </span>
          <div class="hidden leading-tight md:block">
            <p class="max-w-36 truncate text-sm font-semibold">{{ user.sub }}</p>
            <p class="text-[11px] text-muted">{{ roleLabel }}</p>
          </div>
        </div>

        <button
          type="button"
          class="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 text-sm text-muted transition-colors duration-150 hover:border-bad/25 hover:bg-bad-soft hover:text-bad sm:px-3"
          :disabled="signingOut"
          title="退出当前账号"
          @click="emit('logout')"
        >
          <LogOut :size="15" />
          <span class="hidden sm:inline">{{ signingOut ? "退出中" : "退出" }}</span>
        </button>
      </div>
    </div>
  </header>
</template>
