export interface FileCommit {
  id: string;
  parents: string[];
  date: string;
  title: string;
  path: string;
  oldPath?: string;
  status: string;
}
export interface FileHistory {
  revision: string;
  commits: FileCommit[];
  truncated: boolean;
}
