/** 场景管理相关的局部类型定义，供 popup 与 SceneManager 共用。 */

/** 场景分类：主界面一级 Tabs，与后端 category 字段取值一致 */
export const SCENE_CATEGORIES = [
  { value: "text2image", label: "文生图", caption: "Text to Image" },
  { value: "image2image", label: "图生图", caption: "Image to Image" },
  { value: "video", label: "视频", caption: "Video" },
  { value: "gif", label: "GIF", caption: "Animated" },
] as const;

export type SceneCategory = (typeof SCENE_CATEGORIES)[number]["value"];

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
  parent_id?: string | null;
  category?: SceneCategory;
  created_at?: string;
  updated_at?: string;
  result_count?: number;
  images?: PromptImage[];
  children?: PromptChild[];
}

export interface PromptChild extends Omit<PromptItem, "children" | "result_count"> {
  created_at: string;
}

/** 平铺到主界面的结果：所属场景名称与分类 */
export interface PromptResult extends PromptChild {
  parent_name: string;
  parent_category: SceneCategory;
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
  category: SceneCategory;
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

export interface SceneLibraryResult {
  changed?: boolean;
}

export interface NewPromptImage {
  cos_key: string;
  cos_url: string;
  filename: string;
  image_type: "input" | "output";
  sort_order: number;
  content_hash: string;
}
