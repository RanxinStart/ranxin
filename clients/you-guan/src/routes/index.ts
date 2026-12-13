import { RouteRecordRaw } from "vue-router";

// 首页-游戏
const index: RouteRecordRaw = {
  name: "games",
  path: "/",
  component: () => import("@/views/games/index.vue"),
  meta: {
    layout: "IndexLayout",
  },
};

// 设置
const settings: RouteRecordRaw = {
  name: "settings",
  path: "/settings",
  component: () => import("@/views/settings/index.vue"),
  meta: {
    layout: "IndexLayout",
  },
};

// 游戏编辑器（RPG Maker MV/MZ）
const cirnoMod: RouteRecordRaw = {
  name: "cirno-mod",
  path: "/tools/cirno-mod",
  component: () => import("@/views/tools/cirno-mod/index.vue"),
  meta: {
    layout: "IndexLayout",
  },
};

// 网络活动：所有游戏的会话与连接全局汇总
const network: RouteRecordRaw = {
  name: "network",
  path: "/network",
  component: () => import("@/views/network/index.vue"),
  meta: {
    layout: "IndexLayout",
  },
};

// 应用架构：扫描目录 → 引擎识别 → 提供者 → 能力 的可视化
const architecture: RouteRecordRaw = {
  name: "architecture",
  path: "/architecture",
  component: () => import("@/views/architecture/index.vue"),
  meta: {
    layout: "IndexLayout",
  },
};

// 测试（仅 dev 模式注册，生产构建会因 import.meta.env.DEV === false 而被 tree-shake 掉）
const devRoutes: RouteRecordRaw[] = import.meta.env.DEV
  ? [
      {
        name: "test",
        path: "/test",
        component: () => import("@/views/test/index.vue"),
        meta: {
          layout: "IndexLayout",
        },
      } as RouteRecordRaw,
    ]
  : [];

export default [index, settings, cirnoMod, network, architecture, ...devRoutes];
