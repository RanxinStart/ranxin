import type { AppDefinition, AppId } from "./types";

export const apps: Record<AppId, AppDefinition> = {
  "dnf-auction-calculator": {
    id: "dnf-auction-calculator",
    name: "竞拍计算器",
    icon: "⚔",
    color: "#e77c56",
    component: () => import("@/tools/DnfAuctionCalculator/DnfAuctionCalculatorTool.vue"),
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
};
