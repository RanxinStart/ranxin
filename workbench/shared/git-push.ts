export interface GitPushTarget {
  name: string;
  available: boolean;
}
export interface GitPushState {
  branch: string | null;
  commit: string | null;
  remotes: GitPushTarget[];
  revision: string;
  busy: boolean;
}
export interface GitPushResult {
  remote: string;
  status: "success" | "rejected" | "unconfirmed" | "unavailable";
  message: string;
}
