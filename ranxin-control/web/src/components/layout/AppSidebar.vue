<script setup lang="ts">
import {
  Activity,
  ArrowUpRight,
  Boxes,
  ClipboardList,
  FileJson,
  FolderArchive,
  FolderKanban,
  GitBranch,
  Layers3,
  LayoutDashboard,
  LogOut,
  ScanLine,
  ScrollText,
  ShieldCheck,
  Users,
  X,
} from "@lucide/vue";
import { useEventListener } from "@vueuse/core";
import { computed, watch } from "vue";
import { useRoute } from "vue-router";
import { currentUser, logout } from "@/auth";
import AppBrandMark from "@/components/base/AppBrandMark.vue";
import AppIconButton from "@/components/base/AppIconButton.vue";

const open = defineModel<boolean>("open", { default: false });
const route = useRoute();
const groups = [
  {
    label: "工作空间",
    items: [
      { path: "/dashboard", label: "仪表盘", icon: LayoutDashboard },
      { path: "/projects", label: "项目管理", icon: FolderKanban },
    ],
  },
  {
    label: "运行管理",
    items: [
      { path: "/config", label: "配置中心", icon: FileJson, admin: true },
      { path: "/lifecycle", label: "生命周期", icon: Activity },
      { path: "/discovery", label: "服务发现", icon: ScanLine },
      { path: "/http-api", label: "HTTP API", icon: Boxes },
      { path: "/files", label: "文件中心", icon: FolderArchive, admin: true },
      { path: "/git", label: "分支管理", icon: GitBranch },
    ],
  },
  {
    label: "访问与治理",
    items: [
      { path: "/signers", label: "签名者", icon: ShieldCheck, admin: true },
      { path: "/users", label: "用户管理", icon: Users, admin: true },
      { path: "/audit", label: "审计日志", icon: ClipboardList },
      { path: "/login-logs", label: "登录日志", icon: ScrollText, admin: true },
    ],
  },
];
const visibleGroups = computed(() =>
  groups.map((g) => ({
    ...g,
    items: g.items.filter(
      (i) => !("admin" in i && i.admin) || currentUser.value?.role === "super_admin",
    ),
  })),
);
function isActive(path: string) {
  return route.path === path || (path === "/projects" && route.path.startsWith("/projects/"));
}
const role = computed(
  () =>
    ({ super_admin: "超级管理员", admin: "管理员", viewer: "只读用户" })[
      currentUser.value?.role ?? "viewer"
    ],
);
watch(
  () => route.fullPath,
  () => {
    open.value = false;
  },
);
useEventListener("keydown", (e: KeyboardEvent) => {
  if (e.key === "Escape") open.value = false;
});
</script>
<template>
  <button
    type="button"
    v-if="open"
    class="fixed inset-0 z-[35] bg-[#0b1629]/40 lg:hidden"
    aria-label="关闭导航菜单"
    @click="open = false"
  />
  <aside
    class="fixed inset-y-0 left-0 z-40 flex h-dvh w-60 shrink-0 -translate-x-full flex-col border-r border-rx-border bg-rx-panel transition-transform duration-200 invisible lg:sticky lg:top-0 lg:visible lg:translate-x-0"
    :class="{ 'visible translate-x-0 shadow-[16px_0_48px_#0b162920] lg:shadow-none': open }"
  >
    <div class="flex items-center gap-3 px-6 pt-7 pb-6">
      <RouterLink to="/dashboard" class="flex items-center gap-3">
        <AppBrandMark><Layers3 :size="23" /></AppBrandMark>
        <span>
          <strong class="block text-[23px] font-bold leading-tight tracking-[-0.8px]"
            >Ranxin<span class="text-rx-primary">.</span></strong
          >
          <small class="mt-1 block text-[9px] tracking-[2px] text-rx-muted">CONTROL PLANE</small>
        </span>
      </RouterLink>
      <AppIconButton label="关闭导航" class="ml-auto lg:hidden" @click="open = false">
        <X :size="18" />
      </AppIconButton>
    </div>
    <nav class="flex-1 overflow-y-auto px-3.5 pb-6" aria-label="主导航">
      <section v-for="group in visibleGroups" :key="group.label" class="mt-6">
        <p class="mb-2 px-3.5 text-[11px] tracking-[1.3px] text-rx-text-tertiary">
          {{ group.label }}
        </p>
        <RouterLink
          v-for="item in group.items"
          :key="item.path"
          :to="item.path"
          class="my-1 flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-[13px] text-rx-muted hover:bg-rx-panel-elevated hover:text-rx-text"
          :class="
            isActive(item.path)
              ? 'border-rx-primary/15 bg-rx-primary-muted font-semibold text-rx-primary'
              : 'border-transparent'
          "
          :aria-current="route.path === item.path ? 'page' : undefined"
        >
          <component :is="item.icon" :size="18" /><span>{{ item.label }}</span>
          <ArrowUpRight v-if="route.path === item.path" :size="13" class="ml-auto" />
        </RouterLink>
      </section>
    </nav>
    <div class="flex items-center gap-2.5 border-t border-rx-border p-5">
      <span
        class="grid size-[34px] shrink-0 place-items-center rounded-full border border-rx-border bg-rx-panel-elevated text-xs text-rx-primary"
        >{{
          currentUser?.username.slice(0, 1).toUpperCase() || "R"
        }}</span
      >
      <div class="min-w-0 flex-1">
        <p class="text-sm font-medium truncate">{{ currentUser?.username }}</p>
        <p class="text-xs text-rx-muted mt-1">{{ role }}</p>
      </div>
      <AppIconButton label="退出登录" title="退出登录" @click="logout">
        <LogOut :size="17" />
      </AppIconButton>
    </div>
  </aside>
</template>
