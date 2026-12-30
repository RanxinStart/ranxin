export interface RuleCategoryDto {
  id: string;
  title: string;
  description: string;
  children?: RuleCategoryDto[];
}

export interface RuleVersionDto {
  version: string;
  source: string;
  current: boolean;
}

export interface RuleDocumentSummaryDto {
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
  versions: RuleVersionDto[];
}

export interface RuleCatalogResponseDto {
  categories: RuleCategoryDto[];
  documents: RuleDocumentSummaryDto[];
  readGraph: RuleReadEdgeDto[];
}

export type RuleReadEdgeKind = "required" | "conditional" | "reference" | "navigation" | "link";

export interface RuleReadEdgeDto {
  from: string;
  to: string;
  label: string;
  anchor: string;
  context: string;
  kind: RuleReadEdgeKind;
  excerpt: string;
}

export interface RuleVisualItemDto {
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

export interface RuleVisualSectionDto {
  id: string;
  title: string;
  type: string;
  items: RuleVisualItemDto[];
  note?: string;
}

export interface RuleDesignDto {
  layout?: string;
  title: string;
  subtitle: string;
  dialogue?: string;
  caption?: string;
  palette?: Array<{ label: string; value: string; token?: string }>;
  paletteNote?: string;
  typography?: Array<{ role: string; label: string; sample: string; reason: string }>;
  workflow?: RuleVisualItemDto[];
  views?: RuleVisualItemDto[];
  gallery?: {
    samples: Array<{
      id: string;
      kind: string;
      title: string;
      description: string;
      basis: string;
    }>;
    motion: Record<string, unknown> & { description: string };
  };
  usage?: { mode: string; summary: string };
}

export interface RuleExplorationDto {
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

export interface RuleVisualDto {
  kind: string;
  intro: string;
  warning?: string;
  sections: RuleVisualSectionDto[];
  design?: RuleDesignDto;
  exploration?: RuleExplorationDto;
}

export interface RuleDocumentDetailDto {
  document: RuleDocumentSummaryDto;
  sourceText: string;
  visual: RuleVisualDto;
}
