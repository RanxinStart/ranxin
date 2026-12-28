import type { IncomingMessage } from "node:http";

// 仅由通过内部通道验证的工作进程标记；绝不采信 X-Forwarded-* 或浏览器传入的端口。
const verifiedPorts = new WeakMap<IncomingMessage, number>();
export function setPublicPort(req: IncomingMessage, port: number) {
  verifiedPorts.set(req, port);
}
export function requestPort(req: IncomingMessage) {
  return verifiedPorts.get(req) ?? req.socket.localPort;
}
