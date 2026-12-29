/** 创作空间展示数据，不改变清单、文件路径或状态。 */
export interface CreativeGroup {
  id: string;
  title: string;
  description?: string;
  parentId?: string;
  /** 仅声明此分组内登记的静态结构化历史资料。 */
  referenceMode?: "historical";
}

export interface CreativeResource {
  artifactId: string;
  groupId: string;
  title?: string;
  description?: string;
}

export interface CreativeRelationType {
  id: string;
  label: string;
}

export interface CreativeRelation {
  from: string;
  to: string;
  typeId: string;
}

/** 每个项目可自行定义一个只复制纯文本的概览入口。 */
export type CreativeOverviewCopy =
  | { label: string; text: string; briefHeading?: never }
  | { label: string; briefHeading: string; text?: never };

export interface CreativeProjectView {
  schemaVersion: 1;
  summary?: string;
  overviewCopy?: CreativeOverviewCopy;
  groups: CreativeGroup[];
  resources: CreativeResource[];
  highlights?: string[];
  relationTypes?: CreativeRelationType[];
  relations?: CreativeRelation[];
}

export type CreativeViewState =
  | { status: "ready"; data: CreativeProjectView }
  | { status: "absent" }
  | { status: "invalid"; message: string };
