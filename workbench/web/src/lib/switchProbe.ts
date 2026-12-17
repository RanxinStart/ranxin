type ProbeStatus = { stage?: string; registration?: string };
type InvokeProbe = (args: { active?: boolean; details: true }) => Promise<unknown>;

const stages = new Map([
  ["idle", "未开启检测"],
  ["waiting", "尚未观察到组合键"],
  ["alt-seen", "已观察到 Alt"],
  ["tab-without-alt", "收到 Tab，未识别到 Alt"],
  ["modifier-blocked", "有其他修饰键"],
  ["worker-rejected", "回调线程已不是当前登记线程"],
  ["focus-rejected", "回调已到达，前台不是工作台"],
  ["queue-failed", "切换事件入队或发送失败"],
  ["consumed", "已拦截 Alt+Tab"],
  ["dispatched", "切换事件已发送"],
]);
const registrations = new Map([
  ["not-requested", "尚未请求"],
  ["queued", "已请求重新注册"],
  ["worker-absent", "没有可用的登记线程"],
  ["waiting-foreground", "工作台不在前台，等待注册"],
  ["old-valid", "已重装，原钩子先前有效"],
  ["old-invalid", "已重装，原钩子先前失效"],
  ["fresh", "已新装钩子"],
  ["unhook-failed", "移除原钩子失败"],
  ["install-failed", "安装新钩子失败"],
]);

export function parseSwitchProbe(payload: unknown): ProbeStatus {
  if (typeof payload !== "string") return {};
  const [stage, registration] = payload.split("|", 2);
  return {
    stage: stage ? stages.get(stage) : undefined,
    registration: registration ? registrations.get(registration) : undefined,
  };
}

export function createSwitchProbe(invoke: InvokeProbe, display: (status: ProbeStatus) => void) {
  let active = false;
  let armed = false;
  let polling = false;
  let generation = 0;

  async function request(current: number, activate?: boolean) {
    try {
      // 旧宿主忽略 details 并仍返回单段；未实现命令时不给旧宿主反复发送轮询。
      const response = await invoke(
        activate === undefined ? { details: true } : { active: activate, details: true },
      );
      if (!active || current !== generation) return;
      const status = parseSwitchProbe(response);
      if (activate) armed = !!(status.stage || status.registration);
      display(status);
    } catch {
      // 不能让诊断 IPC 的失败影响真实切换；短暂读取失败时保留上次的结果。
    }
  }

  async function setActive(open: boolean) {
    if (active === open) return;
    active = open;
    const current = ++generation;
    armed = false;
    polling = false;
    display({});
    await request(current, open);
  }

  async function poll() {
    if (!active || !armed || polling) return;
    const current = generation;
    polling = true;
    try {
      await request(current);
    } finally {
      if (current === generation) polling = false;
    }
  }

  return { setActive, poll };
}
