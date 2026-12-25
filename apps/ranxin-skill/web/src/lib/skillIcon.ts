import {
  Bot,
  Code2,
  Database,
  FileText,
  Package,
  Palette,
  Search,
  ShieldCheck,
  Sparkles,
  Workflow,
  Wrench,
} from "@lucide/vue";
import type { Component } from "vue";

const tagIcons: Record<string, Component> = {
  development: Code2,
  testing: ShieldCheck,
  operations: Wrench,
  data: Database,
  writing: FileText,
  research: Search,
  design: Palette,
  productivity: Package,
  automation: Workflow,
  "agent-tools": Bot,
};

export function skillIcon(tags: string[]): Component {
  for (const tag of tags) {
    if (tagIcons[tag]) return tagIcons[tag];
  }
  return tags.length ? Sparkles : Package;
}
