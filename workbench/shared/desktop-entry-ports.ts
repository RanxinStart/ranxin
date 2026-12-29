// 固定桌面入口与工作进程交接；业务服务端口不属于启动入口契约。
export const DESKTOP_PORT = 23600;
export const DEV_UI_PORT = 23601;
export const DEV_API_PORT = 23602;
export const DESKTOP_WORKER_PORTS = [23994, 23995, 23996, 23997] as const;
