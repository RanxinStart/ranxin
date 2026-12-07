import {
  CaseSensitive,
  Clapperboard,
  ClipboardPaste,
  FolderTree,
  Gavel,
  Globe,
  Network,
  PenLine,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  UserRoundCog,
  Workflow,
} from "@lucide/vue";
import type { Component } from "vue";
import type { AppDefinition, AppId } from "./types";

export const apps: Record<AppId, AppDefinition> = {
  "dnf-auction-calculator": {
    id: "dnf-auction-calculator",
    name: "竞拍计算器",
    icon: Gavel,
    color: "#e77c56",
    component: () => import("@/tools/DnfAuctionCalculator/CalculatorApp.vue"),
  },
  "text-draft": {
    id: "text-draft",
    name: "文字草稿",
    icon: PenLine,
    color: "#edaa55",
    component: () => import("@/tools/WorkspaceDemo/TextDraft.vue"),
  },
  "text-transform": {
    id: "text-transform",
    name: "文字处理",
    icon: CaseSensitive,
    color: "#7786dd",
    component: () => import("@/tools/WorkspaceDemo/TextTransform.vue"),
  },
  "prompt-composer-role": {
    id: "prompt-composer-role",
    name: "角色部位替换",
    icon: UserRoundCog,
    color: "#6f8fc7",
    component: () => import("@/tools/PromptComposer/RoleApp.vue"),
  },
  "prompt-composer-scene": {
    id: "prompt-composer-scene",
    windowKind: "side-panel",
    name: "分场景构建",
    icon: Workflow,
    color: "#c98f6b",
    component: () => import("@/tools/PromptComposer/SceneApp.vue"),
  },
  "scene-categories": {
    id: "scene-categories",
    parentId: "prompt-composer-scene",
    name: "分类与具体值",
    icon: FolderTree,
    color: "#b48a4e",
    component: () => import("@/tools/PromptComposer/SceneSubApp.vue"),
  },
  "scene-preview": {
    id: "scene-preview",
    parentId: "prompt-composer-scene",
    name: "预览与结果",
    icon: Network,
    color: "#8991c5",
    component: () => import("@/tools/PromptComposer/SceneSubApp.vue"),
  },
  "scene-manager": {
    id: "scene-manager",
    name: "场景参数管理器",
    icon: Clapperboard,
    color: "#7fa48c",
    component: () => import("@/tools/SceneManager/SceneManagerApp.vue"),
  },
  "gilbert-obfuscator": {
    id: "gilbert-obfuscator",
    name: "Gilbert 图片混淆器",
    icon: Shuffle,
    color: "#9b8cd7",
    component: () => import("@/tools/GilbertObfuscator/GilbertApp.vue"),
  },
  "config-hub": {
    id: "config-hub",
    name: "ConfigHub 配置管理器",
    icon: SlidersHorizontal,
    color: "#64748b",
    component: () => import("@/tools/ConfigHub/ConfigHubApp.vue"),
  },
  "clipboard-tray": {
    id: "clipboard-tray",
    windowKind: "right-dock",
    name: "快捷剪切板",
    icon: ClipboardPaste,
    color: "#38bdf8",
    component: () => import("@/tools/ClipboardTray/ClipboardApp.vue"),
  },
  browser: {
    id: "browser",
    name: "浏览器",
    icon: Globe,
    color: "#5b9bf3",
    component: () => import("@/tools/Browser/BrowserApp.vue"),
  },
};

/** 未迁移的旧工具在桌面使用的是通用图标 */
export const legacyAppIcon: Component = Sparkles;
