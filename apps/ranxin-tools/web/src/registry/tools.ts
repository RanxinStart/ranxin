import type { Component } from "vue";

export interface ToolDefinition {
  id: string;
  name: string;
  description: string;
  /** 使用整个视口，隐藏外壳页头/页脚/标题区 */
  fullscreen?: boolean;
  /** 放宽外壳 1280/1200px 最大宽度限制，适配超宽屏工作台类工具 */
  wide?: boolean;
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
    wide: true,
    component: () => import("@/tools/GilbertObfuscator/GilbertObfuscatorTool.vue"),
  },
  "config-hub": {
    id: "config-hub",
    name: "ConfigHub 配置管理器",
    description: "完整配置文件、版本双指针与字段级输出；可轮换、可吊销的访问 Token",
    component: () => import("@/tools/ConfigHub/ConfigHubTool.vue"),
  },
  "prompt-composer": {
    id: "prompt-composer",
    name: "提示词构建台",
    description: "角色部位替换与分场景提示词构建，结果可联动场景参数管理器",
    fullscreen: true,
    component: () => import("@/tools/PromptComposer/PromptComposerTool.vue"),
  },
};

export const getToolsList = () => Object.values(toolsRegistry);
