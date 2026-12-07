import type { AppDefinition, AppId } from "./types";

export const apps: Record<AppId, AppDefinition> = {
  "dnf-auction-calculator": {
    id: "dnf-auction-calculator",
    name: "竞拍计算器",
    icon: "⚔",
    color: "#e77c56",
    component: () => import("@/tools/DnfAuctionCalculator/CalculatorApp.vue"),
  },
  "text-draft": {
    id: "text-draft",
    name: "文字草稿",
    icon: "✎",
    color: "#edaa55",
    component: () => import("@/tools/WorkspaceDemo/TextDraft.vue"),
  },
  "text-transform": {
    id: "text-transform",
    name: "文字处理",
    icon: "Aa",
    color: "#7786dd",
    component: () => import("@/tools/WorkspaceDemo/TextTransform.vue"),
  },
  "prompt-composer-role": {
    id: "prompt-composer-role",
    name: "角色部位替换",
    icon: "◧",
    color: "#6f8fc7",
    component: () => import("@/tools/PromptComposer/RoleApp.vue"),
  },
  "prompt-composer-scene": {
    id: "prompt-composer-scene",
    windowKind: "side-panel",
    name: "分场景构建",
    icon: "◇",
    color: "#c98f6b",
    component: () => import("@/tools/PromptComposer/SceneApp.vue"),
  },
  "scene-categories": {
    id: "scene-categories",
    parentId: "prompt-composer-scene",
    name: "分类与具体值",
    icon: "▦",
    color: "#b48a4e",
    component: () => import("@/tools/PromptComposer/SceneSubApp.vue"),
  },
  "scene-preview": {
    id: "scene-preview",
    parentId: "prompt-composer-scene",
    name: "预览与结果",
    icon: "◫",
    color: "#8991c5",
    component: () => import("@/tools/PromptComposer/SceneSubApp.vue"),
  },
  "scene-manager": {
    id: "scene-manager",
    name: "场景参数管理器",
    icon: "▦",
    color: "#7fa48c",
    component: () => import("@/tools/SceneManager/SceneManagerApp.vue"),
  },
};
