export interface MapNode {
  metadata?: { description?: string; deployable?: boolean; domain?: string; todos?: string[] };
  category: string;
  state: string;
  stack: string[];
  dir: string;
  name: string;
  priority: number;
  changes: number;
  files: { path: string; status: string }[];
  containers: string[];
  routes: { entry: string; domains: string[]; source: string }[];
}
export interface ProjectMap {
  branch: string;
  nodes: MapNode[];
  errors: string[];
}
