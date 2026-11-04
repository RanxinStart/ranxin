<script setup lang="ts">
import { useEventListener } from "@vueuse/core";
import {
  Activity,
  ArrowUpRight,
  Boxes,
  ClipboardList,
  FileJson,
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
} from "lucide-vue-next";
import { computed, watch } from "vue";
import { useRoute } from "vue-router";
import { currentUser, logout } from "@/auth";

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
      { path: "/mcp", label: "MCP 中心", icon: Boxes },
      { path: "/git", label: "分支管理", icon: GitBranch },
    ],
  },
  {
    label: "访问与治理",
    items: [
      { path: "/oauth", label: "MCP 授权", icon: ShieldCheck },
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
    class="sidebar-backdrop lg:hidden"
    aria-label="关闭导航菜单"
    @click="open = false"
  />
  <aside class="app-sidebar" :class="{ 'is-open': open }">
    <div class="sidebar-brand">
      <RouterLink to="/dashboard" class="flex items-center gap-3"
        ><span class="brand-mark"><Layers3 :size="23" /></span
        ><span
          ><strong>Ranxin<span class="text-rx-primary">.</span></strong
          ><small>CONTROL PLANE</small></span
        ></RouterLink
      >
      <button
        type="button"
        class="icon-button ml-auto lg:hidden"
        aria-label="关闭导航"
        @click="open = false"
      >
        <X :size="18" />
      </button>
    </div>
    <nav class="sidebar-nav" aria-label="主导航">
      <section v-for="group in visibleGroups" :key="group.label" class="nav-group">
        <p class="nav-label">{{ group.label }}</p>
        <RouterLink
          v-for="item in group.items"
          :key="item.path"
          :to="item.path"
          class="nav-item"
          :class="{
            active:
              route.path === item.path ||
              (item.path === '/projects' && route.path.startsWith('/projects/')),
          }"
          :aria-current="route.path === item.path ? 'page' : undefined"
        >
          <component :is="item.icon" :size="18" /><span>{{ item.label }}</span>
          <ArrowUpRight v-if="route.path === item.path" :size="13" class="ml-auto" />
        </RouterLink>
      </section>
    </nav>
    <div class="sidebar-account">
      <span class="account-avatar">{{
        currentUser?.username.slice(0, 1).toUpperCase() || "R"
      }}</span>
      <div class="min-w-0 flex-1">
        <p class="text-sm font-medium truncate">{{ currentUser?.username }}</p>
        <p class="text-xs text-rx-muted mt-1">{{ role }}</p>
      </div>
      <button
        type="button"
        class="icon-button"
        aria-label="退出登录"
        title="退出登录"
        @click="logout"
      >
        <LogOut :size="17" />
      </button>
    </div>
  </aside>
</template>
