export interface OnlineTarget {
  id: string;
  name: string;
  url: string;
  kind: "health" | "site";
}

export type OnlineStatus =
  | "healthy"
  | "reachable"
  | "redirect"
  | "http-error"
  | "invalid-health"
  | "timeout"
  | "unreachable";

export interface OnlineReading extends OnlineTarget {
  status: OnlineStatus;
  httpStatus: number | null;
  latencyMs: number;
  checkedAt: string;
}

export const onlineLabels: Record<OnlineStatus, string> = {
  healthy: "健康",
  reachable: "站点可达",
  redirect: "站点重定向",
  "http-error": "HTTP 异常",
  "invalid-health": "健康响应异常",
  timeout: "超时",
  unreachable: "未收到响应",
};
