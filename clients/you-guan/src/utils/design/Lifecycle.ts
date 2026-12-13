// design/Lifecycle.ts
import dayjs from "dayjs";

export enum LifecycleState {
  // 空闲
  IDLE = "idle",
  // 启动中
  STARTING = "starting",
  // 运行中
  RUNNING = "running",
  // 停止中
  STOPPING = "stopping",
  // 已停止
  STOPPED = "stopped",
  // 错误
  ERROR = "error",
}

export interface LifecycleEvent {
  type: "state_change" | "error";
  state: LifecycleState;
  timestamp: Date;
  data?: unknown;
  error?: unknown;
}

/**
 * 通用生命周期管理基类
 * 支持 start/inject/end 三个主要操作
 * 子类必须实现 onStart, onInject, onEnd 三个核心方法
 */
export abstract class Lifecycle {
  // 当前状态
  protected state: LifecycleState = LifecycleState.IDLE;

  // 事件监听器
  protected listeners: Array<(event: LifecycleEvent) => void> = [];

  // 启动过程中请求 end() 时挂起，待 start() 完成后自动执行
  private pendingEnd = false;

  // 状态变更通知
  protected notifyStateChange(newState: LifecycleState, data?: unknown): void {
    this.state = newState;
    const event: LifecycleEvent = {
      type: "state_change",
      state: newState,
      timestamp: dayjs().toDate(),
      data,
    };
    // 拷贝一份再遍历，避免回调中增删监听器或触发状态变更引发重入
    [...this.listeners].forEach((listener) => {
      try {
        listener(event);
      } catch (e) {
        // 单个监听器抛错不应阻断其他监听器或状态机推进
        console.error("[Lifecycle] listener error:", e);
      }
    });
  }

  // 错误通知
  protected notifyError(error: unknown, data?: unknown): void {
    this.state = LifecycleState.ERROR;
    const event: LifecycleEvent = {
      type: "error",
      state: LifecycleState.ERROR,
      timestamp: dayjs().toDate(),
      data,
      error,
    };
    [...this.listeners].forEach((listener) => {
      try {
        listener(event);
      } catch (e) {
        console.error("[Lifecycle] listener error:", e);
      }
    });
  }

  // 注册状态监听器
  onStateChange(callback: (event: LifecycleEvent) => void): () => void {
    this.listeners.push(callback);
    return () => {
      const index = this.listeners.indexOf(callback);
      if (index > -1) this.listeners.splice(index, 1);
    };
  }

  // 获取当前状态
  getState(): LifecycleState {
    return this.state;
  }

  // 检查是否正在运行
  isRunning(): boolean {
    return this.state === LifecycleState.RUNNING;
  }

  // ==================== 核心生命周期方法 ====================

  /**
   * 启动生命周期
   * 顺序执行: onBeforeStart -> onStart -> onAfterStart
   * 启动过程中若被请求 end()，会在 start() 完整走完后自动执行结束流程
   * （必须先切换到 RUNNING 再检查 pendingEnd，否则延迟调用的 end() 会再次
   *   撞上 STARTING 分支导致对象永久卡死）
   */
  async start(context?: unknown): Promise<void> {
    if (
      this.state !== LifecycleState.IDLE &&
      this.state !== LifecycleState.ERROR
    ) {
      throw new Error(`当前状态为${this.state}，无法启动`);
    }

    this.pendingEnd = false;
    try {
      // 1. 执行启动前钩子（可选）
      await this.onBeforeStart(context);

      // 2. 切换到启动中状态
      this.notifyStateChange(LifecycleState.STARTING, { context });

      // 3. 执行核心启动逻辑（必须实现）
      await this.onStart(context);

      // 4. 切换到运行中状态（onStart 已成功完成）
      this.notifyStateChange(LifecycleState.RUNNING, { context });

      // 5. 执行启动后钩子（可选）
      await this.onAfterStart(context);

      // 6. 启动过程中被请求 end()：此时状态已是 RUNNING，end() 可正常执行
      if (this.pendingEnd) {
        this.pendingEnd = false;
        await this.end(context);
      }
    } catch (error) {
      this.notifyError(error, { context, phase: "start" });
      // notifyError 已将状态置为 ERROR，end() 可正常走清理流程
      await this.end(context).catch(() => {});
      throw error;
    }
  }

  /**
   * 注入数据
   * 顺序执行: onBeforeInject -> onInject -> onAfterInject
   */
  async inject(data: unknown): Promise<void> {
    if (this.state !== LifecycleState.RUNNING) {
      throw new Error(`当前状态为${this.state}，无法注入数据`);
    }

    try {
      // 1. 执行注入前钩子（可选）
      await this.onBeforeInject(data);

      // 2. 执行核心注入逻辑（必须实现）
      await this.onInject(data);

      // 3. 执行注入后钩子（可选）
      await this.onAfterInject(data);
    } catch (error) {
      this.notifyError(error, { data, phase: "inject" });
      throw error;
    }
  }

  /**
   * 结束生命周期
   * 顺序执行: onBeforeEnd -> onEnd -> onAfterEnd -> onCleanup
   *
   * 状态处理：
   * - IDLE / STOPPED：直接返回，无需重复清理
   * - STARTING：标记 pendingEnd，由 start() 完成后自动执行（避免抛错导致对象僵死）
   * - RUNNING / ERROR：执行完整清理流程
   *   （ERROR 状态同样需要清理，避免资源泄漏）
   */
  async end(context?: unknown): Promise<void> {
    if (
      this.state === LifecycleState.STOPPED ||
      this.state === LifecycleState.IDLE
    ) {
      return; // 已经停止或未启动，无需操作
    }

    // 启动中无法立即结束（onStart 仍在执行），延迟到 start() 完成后处理
    if (this.state === LifecycleState.STARTING) {
      this.pendingEnd = true;
      return;
    }

    try {
      // 1. 切换到停止中状态
      this.notifyStateChange(LifecycleState.STOPPING, { context });

      // 2. 执行结束前钩子（可选）
      await this.onBeforeEnd(context);

      // 3. 执行核心结束逻辑（必须实现，需容忍 ERROR 状态下部分资源未初始化的情况）
      await this.onEnd(context);

      // 4. 切换到已停止状态
      this.notifyStateChange(LifecycleState.STOPPED, { context });

      // 5. 执行结束后钩子（可选）
      await this.onAfterEnd(context);

      // 6. 执行清理钩子（可选）
      await this.onCleanup(context);
    } catch (error) {
      this.notifyError(error, { context, phase: "end" });
      throw error;
    }
  }

  // ==================== 可选生命周期钩子 ====================

  /**
   * 启动前钩子（可选）
   * 在 onStart 之前执行
   */
  protected async onBeforeStart(_?: unknown): Promise<void> {}

  /**
   * 启动后钩子（可选）
   * 在 onStart 之后执行
   */
  protected async onAfterStart(_?: unknown): Promise<void> {}

  /**
   * 注入前钩子（可选）
   * 在 onInject 之前执行
   */
  protected async onBeforeInject(_: unknown): Promise<void> {}

  /**
   * 注入后钩子（可选）
   * 在 onInject 之后执行
   */
  protected async onAfterInject(_: unknown): Promise<void> {}

  /**
   * 结束前钩子（可选）
   * 在 onEnd 之前执行
   */
  protected async onBeforeEnd(_?: unknown): Promise<void> {}

  /**
   * 结束后钩子（可选）
   * 在 onEnd 之后执行
   */
  protected async onAfterEnd(_?: unknown): Promise<void> {}

  /**
   * 清理钩子（可选）
   * 在结束后执行，用于资源清理
   */
  protected async onCleanup(_?: unknown): Promise<void> {}

  // ==================== 抽象方法（必须实现） ====================

  /**
   * 核心启动逻辑（必须实现）
   * 如果未实现，调用 start() 时会抛出错误
   * 如果await时，当前状态会切换到 启动中，await完成后切换到 运行中
   */
  protected abstract onStart(context?: unknown): Promise<void>;

  /**
   * 核心注入逻辑（必须实现）
   * 如果未实现，调用 inject() 时会抛出错误
   * 如果await时，当前状态会切换到 注入中，await完成后切换到 运行中
   */
  protected abstract onInject(data: unknown): Promise<void>;

  /**
   * 核心结束逻辑（必须实现）
   * 如果未实现，调用 end() 时会抛出错误
   * 如果await时，当前状态会切换到 停止中，await完成后切换到 已停止
   * 注意：ERROR 状态下也会调用此方法，需容忍部分资源未初始化的情况
   */
  protected abstract onEnd(context?: unknown): Promise<void>;
}
