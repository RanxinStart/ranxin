export interface DependencyUse {
  name: string;
  section:
    | "dependencies"
    | "devDependencies"
    | "optionalDependencies"
    | "peerDependencies"
    | "buildDependencies"
    | "transitive";
  specifier: string;
  requirement: string;
  catalog: string | null;
  locked: string | null;
  parents?: string[];
}

export type DependencyLanguage = "javascript" | "rust" | "python";

export interface DependencyProject {
  name: string;
  path: string;
  scope: "workspace" | "standalone";
  language: DependencyLanguage;
  lockFile: string | null;
  transitiveAvailable: boolean;
  dependencies: DependencyUse[];
}

export interface DependencyOverview {
  projects: DependencyProject[];
  catalogs: Record<string, Record<string, string>>;
  lockAvailable: boolean;
}
