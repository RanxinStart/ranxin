import type { Component } from "vue";

export interface ToolDefinition {
  id: string;
  name: string;
  description: string;
  component: () => Promise<{ default: Component }>;
}

export const toolsRegistry: Record<string, ToolDefinition> = {
  "scene-manager": {
    id: "scene-manager",
    name: "场景参数管理器",
    description: "管理 Agent 的 Prompt 场景模板与推演结果",
    component: () => import("@/tools/SceneManager/SceneManagerTool.vue"),
  },
  "dnf-auction-calculator": {
    id: "dnf-auction-calculator",
    name: "DNF 竞拍收益计算器",
    description: "计算 DNF 团本竞拍中买家与队友的收益分配",
    component: () => import("@/tools/DnfAuctionCalculator/DnfAuctionCalculatorTool.vue"),
  },
  "gilbert-obfuscator": {
    id: "gilbert-obfuscator",
    name: "Gilbert 图片混淆器",
    description: "基于 Gilbert 曲线的图片像素混淆与还原（通用格式兼容），全程本地处理",
    component: () => import("@/tools/GilbertObfuscator/GilbertObfuscatorTool.vue"),
  },
  "config-hub": {
    id: "config-hub",
    name: "ConfigHub 配置管理器",
    description: "完整配置文件、版本双指针与字段级输出；可轮换、可吊销的访问 Token",
    component: () => import("@/tools/ConfigHub/ConfigHubTool.vue"),
  },
};

export const getToolsList = () => Object.values(toolsRegistry);
