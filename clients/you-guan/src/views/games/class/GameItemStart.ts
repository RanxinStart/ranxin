import { Lifecycle } from "@/utils/design/Lifecycle";

import { startProgram, startProgramWithLocale } from "@/rust/fs";
import {
  prepareGame,
  detachGame,
} from "@/rust/gameSession";
import type { GameItem } from "./GameItem";
import { fileExists } from "@/utils/fs";
import { dirname } from "@tauri-apps/api/path";
import { message } from "@tauri-apps/plugin-dialog";
import dayjs from "dayjs";
import systemConfig from "@/utils/class/SystemConfig/SystemConfig";
import { rememberLaunchedGame } from "@/utils/lastLaunch";
import { netBlockBegin, netBlockBindState, netBlockEnd } from "@/rust/netActivity";
import type { BlockStatus } from "@/rust/netActivity";
import { usePopupWindowsDialog } from "@/popup/Popup/WindowsDialog";

// 游戏启动生命周期
//
//   onBeforeStart  → 启动前准备（插件 prepare：怎么注入由插件决定，落盘/备份/清单由宿主做）
//   onStart        → 拉进程（含 JP 时区与 CE）
//   onEnd          → 退出后撤销（宿主按清单还原，只还原「宿主托管」的补丁）
//
// 这里不再有任何「认识引擎」的知识：找 www 目录、注入标记、备份后缀、端口
// 全部在插件与宿主里。前端只负责把脚本内容交出去、把老板键（CE / JP）拉起来。
import cirnoModScript from "./cirno-mod.js?raw";
import cirnoTrsCoreScript from "./cirno-trs-core.js?raw";

// 翻译 key 规范（cirno-trs-core.js）是「注入脚本」与「前端适配层」共用的唯一实现。
// 由于游戏里只能注入单个经典脚本（不能 import），这里在交给宿主前把 core 拼在
// cirno-mod.js 之前，保证两边跑的是同一份代码。
const CIRNO_JS_BUNDLED = `${cirnoTrsCoreScript}\n${cirnoModScript}`;

export class GameItemStart extends Lifecycle {
  private gameItem: GameItem;
  private startTime: number = dayjs().valueOf();

  constructor(gameItem: GameItem) {
    super();
    this.gameItem = gameItem;
  }

  protected async onBeforeStart() {
    const { program } = this.gameItem.origin.systemData;
    if (!(await fileExists(program))) {
      await this.gameItem.operation.handleSelectExe();
    }
    // 准备失败不抛错：游戏照常启动，只是编辑器连不上。
    await this.prepareEditor();
  }

  protected async onStart() {
    const { program } = this.gameItem.origin.systemData;
    const ceOn = !!this.gameItem.origin?.systemData?.ce;
    // JP 时区是独立启动修饰，与 CE 互不影响
    // 通过 spawn jp_launcher.exe（内部调用 LocaleEmulator LeCreateProcess）以日语区域启动子进程
    const jpLocaleOn = !!this.gameItem.origin?.systemData?.jpLocale;
    // 阻止联网同样是独立启动修饰
    const blockOn = !!this.gameItem.origin?.systemData?.blockNetwork;

    // 记下这次启动的游戏目录：编辑器没有实时连接时靠它认出引擎。
    // 不 await —— 记录失败不该影响启动。
    if (program) {
      dirname(program).then((d) => rememberLaunchedGame(d)).catch(() => {});
    }

    // CE：启动游戏后紧接着拉起 Cheat Engine（附加到游戏进程）
    // CE 本身是中国程序，不走 JP时区分支
    if (ceOn) {
      try {
        const cePath = await systemConfig.getConfig("ceProgram");
        if (cePath && (await fileExists(cePath))) {
          // 不 await：CE 与游戏并行运行，CE 退出不应影响游戏生命周期
          startProgram(cePath).catch((e) => console.error("[CE] 启动失败:", e));
        } else {
          console.warn("[CE] 未配置 Cheat Engine 路径或文件不存在");
        }
      } catch (e) {
        console.error("[CE] 读取配置失败:", e);
      }
    }

    // 阻止联网：规则必须在游戏启动前就位，否则首包会漏拦。
    // 规则由提权辅助进程建立；游戏仍由柚罐以普通权限启动，不会被连带提权。
    let blockStatus: BlockStatus | null = null;
    if (blockOn && program) {
      try {
        // JP 时区走启动器，拿不到游戏真实 PID；那种情况让辅助进程按路径绑定
        const st = await netBlockBegin(program, !jpLocaleOn);
        blockStatus = st;
        if (st.state !== "ready") {
          console.warn("[Net] 规则未生效:", st.message);
          if (!(await this.confirmStartWithoutBlock(st.message, st))) {
            return;
          }
        }
      } catch (e) {
        const msg = typeof e === "string" ? e : ((e as Error)?.message ?? String(e));
        console.error("[Net] 启动前拦截失败:", msg);
        // 异常也必须让用户明确选择，不能只发一条提示就照常启动
        if (!(await this.confirmStartWithoutBlock(msg, null))) {
          return;
        }
      }
    }

    // 主程序启动：jpLocale 开启时通过 jp_launcher.exe + LeCreateProcess 以日语区域启动
    const launchPromise = jpLocaleOn
      ? startProgramWithLocale(program)
      : startProgram(program, [], blockStatus?.pidFile);

    // 规则生效 ≠ 拦到了。
    // 辅助进程按 exe 路径找进程，若游戏是通过启动器或区域重定向起的，实际联网的是另一个
    // exe，规则匹配不上。这种情况必须在界面上说出来，否则用户以为开了就在拦。
    if (blockStatus?.state === "ready" && blockStatus.readyFile) {
      void this.confirmBind(blockStatus.readyFile);
    }

    launchPromise
      .then(() => {
        this.end();
      })
      .catch((e: unknown) => {
        // 启动失败必须反馈给用户（tauri-commands.md §1.2）
        // 错误可能是 String（Rust 端 Err）或 Error（invoke 层）
        const msg = typeof e === "string" ? e : (e as Error)?.message ?? String(e);
        console.error("[GameItemStart] 启动失败:", msg);
        message(msg, { title: "启动失败", kind: "error" }).catch(() => {});
        this.end();
      });
  }

  /**
   * 运行时数据注入。
   *
   * 编辑器读写的注入在**启动前**就完成了（`prepareEditor` → 宿主的 prepare），
   * 这里没有额外工作；保留实现是因为基类把 inject 定义成独立阶段。
   */
  protected async onInject() {
    // no-op
  }

  protected async onEnd() {
    // 撤销必须最先做：哪怕后面的统计/清理失败，也不能把改动留在游戏目录。
    // 游戏进程已退出（startProgram / jp_launcher 都是等待退出才返回）。
    const { program } = this.gameItem.origin.systemData;
    if (!program) return;
    const gameDir = await dirname(program).catch(() => "");
    if (!gameDir) return;
    try {
      const r = await detachGame(gameDir);
      if (r.restored) console.log("[Session] 已还原启动前的改动");
    } catch (e) {
      console.error("[Session] 还原失败:", e);
    }
  }

  protected async onAfterStart() {
    this.startTime = dayjs().valueOf();
  }

  protected async onAfterEnd() {
    const runTime = dayjs().valueOf() - this.startTime;
    this.gameItem.operation.updateGameOrigin({
      runInfo: {
        lastRunTime: dayjs().valueOf(),
        runTime: (this.gameItem.origin.runInfo.runTime || 0) + runTime,
        runCount: (this.gameItem.origin.runInfo.runCount || 0) + 1,
      },
    });
  }

  /**
   * 拦截未生效时让用户明确选择「照常启动」还是「取消启动」。
   *
   * 不允许静默降级：用户以为开了拦截，实际裸奔，比功能不可用更糟。
   * 取消启动时必须主动撤销规则——`end()` 只结束生命周期，不会回收辅助进程。
   */
  private async confirmStartWithoutBlock(
    reason: string,
    st: BlockStatus | null,
  ): Promise<boolean> {
    const r = await usePopupWindowsDialog({
      title: "规则未生效",
      width: 440,
      height: "auto",
      showClose: false,
      content: `${reason}。可以照常启动，但这一局不会有拦截记录。`,
    });
    if (!r?.confirmed) {
      if (st?.cancelFile) {
        // 取消启动必须确认规则已撤销。等不到回执就明确告诉用户，
        // 不能让"发了信号"冒充"已经清理干净"。
        const end = await netBlockEnd(st.cancelFile, st.endFile).catch(
          (e) => ({ state: "error", detail: String(e) }),
        );
        if (end.state !== "confirmed") {
          void message(
            `拦截规则可能没有完全撤销（${end.state}）：${end.detail}。若游戏无法联网，请重新打开本应用。`,
            { title: "清理未确认", kind: "warning" },
          ).catch(() => {});
        }
      }
      this.end();
      return false;
    }
    return true;
  }

  /**
   * 启动后确认规则真的绑上了游戏进程。
   *
   * 延迟查询而不是立刻查：游戏从 CreateProcess 到主线程起来有几百毫秒到十几秒。
   * 正常情况下辅助进程 120ms 轮询一次，几秒内就能绑上；一直 pending 基本等于没匹配上。
   */
  private async confirmBind(readyFile: string) {
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      try {
        const bs = await netBlockBindState(readyFile);
        if (bs.state === "bound") return;
        if (bs.state === "unbound" || bs.state === "gone") break;
      } catch {
        return;
      }
    }
    const msg =
      "规则已建立，但没找到这个游戏对应的进程。如果它是通过启动器启动的，" +
      "实际联网的可能是另一个程序，这一局不会被拦，网络活动里也不会有记录。";
    void message(msg, { title: "拦截可能未生效", kind: "warning" }).catch(
      () => {},
    );
  }

  /**
   * 启动前准备：把注入脚本交给宿主的生命周期，由它问插件「怎么注入」并落盘。
   *
   * 插件返回 `needsUserAction`（例如 VX Ace 要替换几十 MB 归档）时什么都不做，
   * 用户仍然可以在游戏详情页手动启用。
   */
  private async prepareEditor() {
    const { program } = this.gameItem.origin.systemData;
    if (!program) return;
    const gameDir = await dirname(program).catch(() => "");
    if (!gameDir) return;

    try {
      const prep = await prepareGame(gameDir, {
        "cirno-mod.js": CIRNO_JS_BUNDLED,
      });
      if (prep.needsUserAction) {
        console.info("[Session] 这个引擎需要手动启用编辑器:", prep.reason);
      }
    } catch (e) {
      const msg = typeof e === "string" ? e : (e as Error)?.message ?? String(e);
      console.error("[Session] 启动前准备失败:", msg);
      // 权限不足等属于硬失败：游戏仍按原版启动，但要说清楚为什么编辑器连不上。
      // 不 await —— 失败提示不能把游戏启动卡住。
      void message(`${msg}\n\n游戏将以原版启动，编辑器无法连接。`, {
        title: "编辑器准备失败",
        kind: "warning",
      }).catch(() => {});
    }
  }
}

export default GameItemStart;
