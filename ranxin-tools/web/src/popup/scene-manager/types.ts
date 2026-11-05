/** 场景管理相关的局部类型定义，供 popup 与 SceneManager 共用。 */

export interface PromptImage {
  id: string;
  cos_key?: string;
  cos_url: string;
  filename?: string;
  content_hash?: string;
  image_type: "input" | "output";
  sort_order?: number;
}

export interface PromptItem {
  id: string;
  name?: string;
  description?: string | null;
  current_prompt?: string | null;
  pre_prompt_id?: string | null;
  created_at?: string;
  updated_at?: string;
  result_count?: number;
  images?: PromptImage[];
  children?: PromptChild[];
}

export interface PromptChild extends Omit<PromptItem, "children" | "result_count"> {
  created_at: string;
}

export interface PrePrompt {
  id: string;
  title: string;
  content: string;
}

export interface PromptItemPayload {
  name: string;
  description: string;
  current_prompt: string;
  pre_prompt_id: string | null;
}

export interface PrePromptManagerResult {
  selectedId?: string | null;
  prePrompts?: PrePrompt[];
}

export interface OutputImageListResult {
  changed?: boolean;
  outputImages?: PromptImage[];
}

export interface ResultFormModalResult {
  current_prompt?: string | null;
  inputImageFiles?: File[];
  outputImageFile?: File | null;
}

export interface ChildResultDetailResult {
  overwrite?: boolean;
  forkFrom?: PromptChild;
  deleted?: boolean;
  refresh?: boolean;
}

export interface PromptItemDetailResult {
  refresh?: boolean;
  openItem?: PromptItem;
  forkFrom?: PromptChild;
}

export interface NewPromptImage {
  cos_key: string;
  cos_url: string;
  filename: string;
  image_type: "input" | "output";
  sort_order: number;
  content_hash: string;
}
