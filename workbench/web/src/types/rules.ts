export interface RuleCategory {
  id: string;
  title: string;
  description: string;
  children?: RuleCategory[];
}

export interface RuleVersion {
  version: string;
  source: string;
  current: boolean;
}

export interface RuleDocumentSummary {
  id: string;
  title: string;
  source: string;
  purpose: string;
  status: string;
  enabled: boolean;
  categoryId: string | null;
  category: string;
  version: string;
  topics: string[];
  versions: RuleVersion[];
}

export interface RuleCatalog {
  categories: RuleCategory[];
  documents: RuleDocumentSummary[];
  readGraph?: RuleReadEdge[];
}

export type RuleReadEdgeKind = "required" | "conditional" | "reference" | "navigation" | "link";

export interface RuleReadEdge {
  from: string;
  to: string;
  label: string;
  anchor: string;
  context: string;
  kind?: RuleReadEdgeKind;
  excerpt?: string;
}

export interface RuleVisualItem {
  title?: string;
  body?: string;
  boundary?: string;
  kind?: string;
  points?: string[];
  when?: string;
  action?: string;
  evidence?: string;
  command?: string;
  note?: string;
}

export interface RuleVisualSection {
  id: string;
  title: string;
  type: string;
  items: RuleVisualItem[];
  note?: string;
}

export interface RuleDesign {
  layout?: string;
  title: string;
  subtitle: string;
  dialogue?: string;
  caption?: string;
  palette?: Array<{ label: string; value: string; token?: string }>;
  paletteNote?: string;
  typography?: Array<{ role: string; label: string; sample: string; reason: string }>;
  workflow?: RuleVisualItem[];
  views?: RuleVisualItem[];
  illustration?: string;
  gallery?: {
    samples: Array<{
      id: string;
      kind: string;
      title: string;
      description: string;
      basis: string;
    }>;
    motion: {
      description: string;
      fadeMs?: number;
      breatheMs?: number;
      textMs?: number;
      transitionMs?: number;
      glitchMs?: number;
      pulseMs?: number;
    };
  };
  usage?: { mode: string; summary: string };
}

export interface RuleExploration {
  groups: Array<{ id: string; title: string; description: string }>;
  topics: Array<{
    id: string;
    group: string;
    title: string;
    intro: string;
    angles: string[];
    questions: string[];
    research: string;
  }>;
}

export interface RuleVisual {
  kind: string;
  intro: string;
  warning?: string;
  sections: RuleVisualSection[];
  design?: RuleDesign;
  exploration?: RuleExploration;
}

export interface RuleDocumentDetail {
  document: RuleDocumentSummary;
  sourceText: string;
  visual: RuleVisual;
}
