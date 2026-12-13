import dayjs from "dayjs";
import { Tag, GameTypeKey, VoiceKey } from "./GameEnum";

function createSystemData() {
  return {
    // 启动程序
    program: "",
    // 额外启动器
    extraProgram: "",
    // 已废弃：注入现在默认开启（GameItemStart 自动注入 / 退出还原），
    // 字段保留只为让旧库数据继续能解析，UI 不再读写它
    cirno: false,
    // VNR
    vnr: false,
    // CE
    ce: false,
    // JP时区：启动时通过 jp_launcher.exe（调用 LocaleEmulator LeCreateProcess）以日语区域启动
    // 独立启动选项，不参与 cirno/vnr/ce 互斥
    jpLocale: false,
    // 阻止联网：启动前由辅助进程建 WFP 规则，游戏退出后撤销。需要一次管理员确认。
    // 与 jpLocale/ce 一样是独立启动修饰项，互不影响。
    blockNetwork: false,
    // 置顶图片文件名列表（数组顺序即置顶优先级，最近的在开头）
    pinnedImages: [] as string[],
  };
}

function createSystemInfo() {
  return {
    // 原始路径
    originPath: "",
    // 文件夹路径
    folderPath: "",
    // 文件夹名称
    folderName: "",
    // 游戏夹路径
    gamePath: "",
    // 资源夹路径
    assetsPath: "",
    // 创建时间
    createTime: dayjs().valueOf(),
    // 添加方式：copy=拷贝模式，link=标记模式（仅记录源路径不复制）
    addMode: "copy" as "copy" | "link",
    // 标记模式下的源游戏目录路径（addMode=link 时有效，启动/注入时直接使用此路径）
    sourcePath: "",
  };
}

function createRunInfo() {
  return {
    // 运行时长
    runTime: 0,
    // 运行次数
    runCount: 0,
    // 最后运行时间
    lastRunTime: 0,
  };
}

export function getDefaultOrigin() {
  return {
    name: "未知",
    originName: null as string | null,
    rj: null as string | null,
    pixel: "auto",
    type: "NONE" as GameTypeKey,
    tags: [] as Tag[],
    voice: "NONE" as VoiceKey,
    version: null as string | null,
    user: {
      // 进度
      progress: 0,
    },
    evaluate: {
      // 推荐分
      recommend: 0,
      // 游戏性
      gameplay: 0,
      // 高精画
      hires: 0,
      // Guro等级
      guroLevel: 0,
      // Guro占比
      guroProportion: 0,
      // 游戏通关时长
      gameTime: 0,
    },
    toChinese: {
      // 0=未汉化 1=已汉化 2=原生
      status: 0 as 0 | 1 | 2,
      // 汉化进度
      progress: 0,
      // 机翻
      mechanical: false,
    },
    // 内部数据
    systemData: createSystemData(),
    // 内部信息
    systemInfo: createSystemInfo(),
    // 游戏运行信息
    runInfo: createRunInfo(),
  };
}

export type GameOrigin = ReturnType<typeof getDefaultOrigin>;
