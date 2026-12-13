<script lang="tsx" setup>
import { usePopupAll } from "@stardev/fn-component-gen";
import { removeFile } from "@/rust/fs";
import { usePopupAddImage } from "@/popup/Popup/AddImage";
import { usePopupImagePreview } from "@/popup/Popup/ImagePreview";
import { usePopupContextMenu } from "@/popup/Popup/ContextMenu";
import { GameItem } from "@/views/games/class/GameItem";
import { TLoaderImage } from "@/views/games/class/GameItemOperation";
import { getImageURL } from "@/utils/fs";
import RImage from "@/components/Image/Image.vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { dirname, basename } from "@tauri-apps/api/path";
import { getDefaultOrigin } from "@/model/GameOrigin";
import { cloneDeep } from "lodash-es";
import { GAME_TYPE_MAP, GameTypeKey, VOICE_MAP, VoiceKey } from "@/model/GameEnum";
import dayjs from "dayjs";
import {
  Switch,
  Listbox,
  ListboxButton,
  ListboxOptions,
  ListboxOption,
} from "@headlessui/vue";
import { normalizeTimestamp } from "@/utils/time";
import GameDetailsCard from "./GameDetailsCard.vue";
import CheckTag from "@/components/CheckTag/CheckTag.vue";
import { useEngineContext } from "@/views/tools/cirno-mod/composables/useEngineContext";
import {
  resolveEngine,
  invokeEnginePlugin,
  installEnginePlan,
  getEngineInstallState,
  restoreEnginePatch,
} from "@/rust/enginePlugin";
import { usePopupWindowsDialog } from "@/popup/Popup/WindowsDialog";
import { useMessage } from "naive-ui";
import { privacyEpoch } from "@/utils/privacy";
import ProgressBar from "./ProgressBar.vue";

const { visible, close } = usePopupAll();
const router = useRouter();

type TProps = {
  gameItem: GameItem;
};
const props = defineProps<TProps>();
const { t } = useI18n();

async function handelContextMenu(path: string) {
  const isPinned = await props.gameItem.operation.isImagePinned(path);
  await usePopupContextMenu({
    options: [
      {
        label: isPinned ? t("game.action.unpin_image") : t("game.action.pin_image"),
        key: "pin",
        props: {
          async onClick() {
            if (isPinned) {
              await props.gameItem.operation.unpinImage(path);
            } else {
              await props.gameItem.operation.pinImage(path);
            }
            // 重新加载图片（按新的置顶顺序排序）并保持当前图片可见
            images.value = await props.gameItem.operation.getGameImages();
            const newIndex = images.value.findIndex((item) => item.path === path);
            if (newIndex !== -1) {
              currentImageIndex.value = newIndex;
            }
          },
        },
      },
      {
        label: t("game.action.remove_image"),
        key: "delete",
        props: {
          async onClick() {
            await removeFile(path);
            const index = images.value.findIndex((item) => item.path === path);
            if (index !== -1) {
              images.value.splice(index, 1);
            }
          },
        },
      },
    ],
  });
}

const currentImageIndex = ref(0);

const goToSlide = (index: number) => {
  currentImageIndex.value = index;
};

const dotRenderList = computed(() => {
  const total = images.value.length;
  const currentIndex = currentImageIndex.value;
  if (total <= 5) {
    return Array.from({ length: total }, (_, index) => index);
  }
  if (currentIndex <= 2) {
    return Array.from({ length: 5 }, (_, index) => index);
  }
  if (currentIndex >= total - 3) {
    return Array.from({ length: 5 }, (_, index) => total - 5 + index);
  }
  return Array.from({ length: 5 }, (_, index) => currentIndex - 2 + index);
});

function swapImages(fromIndex: number, toIndex: number) {
  if (fromIndex === toIndex) return;
  const newImages = [...images.value];
  [newImages[fromIndex], newImages[toIndex]] = [newImages[toIndex], newImages[fromIndex]];
  images.value = newImages;
}

const Carousel = () => {
  return (
    <div class="carousel-container">
      <div class="carousel-stage">
        <div class="carousel-viewport overflow-hidden">
          <div
            class="carousel-track flex transition-transform duration-300 ease-out"
            style={`transform: translateX(-${currentImageIndex.value * 100}%)`}
          >
            {images.value.map((item, index) => (
              <div key={index} class="carousel-slide min-w-full">
                <RImage
                  class="card-cover"
                  src={item.promise}
                  onClick={async () =>
                    usePopupImagePreview({ imageSrc: await item.promise })
                  }
                  onContextmenu={() => handelContextMenu(item.path)}
                />
              </div>
            ))}
          </div>
        </div>
        <div class="cg-frame frame-tl"></div>
        <div class="cg-frame frame-tr"></div>
        <div class="cg-frame frame-bl"></div>
        <div class="cg-frame frame-br"></div>
      </div>
      {images.value.length > 1 && (
        <div style="padding: 3px; display: grid; grid-template-columns: repeat(5, 1fr); gap: 0 3px;">
          {dotRenderList.value.map((index) => (
            <div
              key={index}
              draggable={true}
              onDragstart={(e: DragEvent) => {
                e.dataTransfer!.effectAllowed = 'move';
                e.dataTransfer!.setData('text/plain', String(index));
              }}
              onDragover={(e: DragEvent) => { e.preventDefault(); }}
              onDrop={(e: DragEvent) => {
                e.preventDefault();
                const fromIndex = Number(e.dataTransfer!.getData('text/plain'));
                swapImages(fromIndex, index);
              }}
            >
              <div class="custom-dots">
                {index === currentImageIndex.value && (
                  <>
                    <svg
                      class="dots-polygon"
                      viewBox="0 0 2 1"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <polygon points="1,0 2,1 0,1" fill="var(--theme-color)" />
                    </svg>
                    <div class="dots-border"></div>
                  </>
                )}
                <RImage
                  class={`card-cover cursor-pointer ${index === currentImageIndex.value ? "active" : ""}`}
                  src={images.value[index].promise}
                  onClick={() => goToSlide(index)}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const images = ref<TLoaderImage[]>([]);

const handleSelectExe = async () => {
  await props.gameItem.operation.handleSelectExe();
  // 换了启动程序，目录可能也变了，引擎属性要跟着重测
  void detectEngine();
};

// 运行状态从 GameItem 实例读取，避免详情页关闭/重开导致状态丢失
const programRunning = computed(() => props.gameItem.running.value);
// 游戏本体是否已被删除（仅删除 Game/ 内容后置真）
const filesDeleted = computed(() => props.gameItem.filesDeleted.value);
// 启动按钮文案：运行中 > 已被删除 > 开始
const startButtonText = computed(() => {
  if (programRunning.value) return t("game.action.run_status_running");
  if (filesDeleted.value) return t("game.action.files_deleted");
  return t("game.action.start_button");
});
async function handleStartProgram() {
  // 游戏本体已删除时不允许启动
  if (props.gameItem.filesDeleted.value) return;
  // 注入与还原由 GameItemStart 负责（检测到 MV/MZ 就注入，退出即还原）。
  // 这里只负责启动：不等待游戏结束，也不跳编辑器 —— 想改的时候自己进编辑器页。
  await props.gameItem.operation.startGame();
}

// CE 是启动修饰（并行拉起 Cheat Engine），不再是互斥组的一员：
// 编辑器注入已经默认发生，不需要也不应该和它二选一。
function toggleCe() {
  props.gameItem.operation.updateGameOrigin({
    systemData: { ce: !props.gameItem.origin.systemData.ce },
  });
}

/** 打开应用架构页，并把当前游戏作为分析目标 */
async function openArchitecture() {
  const program = props.gameItem.origin.systemData.program;
  if (program) {
    try {
      // 不 await 解析：插件探测可能很慢，先让页面出来再逐层填充
      void useEngineContext().setGameDir(await dirname(program));
    } catch {
      // 路径取不到时仍可进入架构页，用户可以在那里手动选目录
    }
  }
  close(null);
  await router.push("/architecture");
}

// ─── 引擎识别 ────────────────────────────────────────────────────────────────
// 只读、自动检测：引擎是推断出来的，不该让用户手填。
// 判定走和其它页面同一条链路（engine_resolve → 插件 probe），
// 所以启动区显示的就是「应用架构」页认的那个引擎，不存在两套口径。
const engineName = ref("");
const engineEvidence = ref<string[]>([]);
/** 未识别时的原因（可能压根没加载插件，也可能是插件都不认识） */
const engineHint = ref("");
const engineDetecting = ref(false);
const engineId = ref("");
/** 编辑器桥是否已安装（只认归档类补丁，翻译补丁不算） */
const bridgeInstalled = ref(false);
/** 已装了别的补丁（如翻译），桥不能叠装 */
const otherPatchInstalled = ref(false);
const bridgeBusy = ref(false);
const message = useMessage();

const engineIsRgss = computed(() =>
  /^rpgmaker-(vxace|vx|xp)$/.test(engineId.value || ""),
);

/** 游戏目录：优先启动程序所在目录，其次游戏根目录 */
async function resolveGameDir(): Promise<string> {
  const program = props.gameItem.origin.systemData.program;
  let dir = props.gameItem.origin.systemInfo.gamePath || "";
  if (program) dir = await dirname(program).catch(() => dir);
  return dir;
}

async function defaultWorkDir(gameDir: string): Promise<string> {
  const parent = await dirname(gameDir).catch(() => "");
  const name = await basename(gameDir).catch(() => "game");
  return parent ? `${parent}/youguan-work/${name}` : `youguan-work/${name}`;
}

async function refreshBridgeState(dir: string) {
  try {
    const st = await getEngineInstallState(dir);
    const files = (st.manifest?.files ?? []).map((f) => f.toLowerCase());
    const isBridge = files.some(
      (f) => f.endsWith(".rgss3a") || f.endsWith(".rgssad") || f.endsWith(".rgss2a"),
    );
    bridgeInstalled.value = !!st.installed && isBridge;
    otherPatchInstalled.value = !!st.installed && !isBridge;
  } catch {
    bridgeInstalled.value = false;
    otherPatchInstalled.value = false;
  }
}

// 运行时文件桥：装进归档的 Ruby 段，游戏启动后通过 .youguan 交换数据。
// 只对 RGSS 引擎（VX Ace / VX / XP）显示，其它引擎没有这条通道。
async function toggleBridge() {
  if (bridgeBusy.value) return;
  const dir = await resolveGameDir();
  if (!dir) {
    message.warning("找不到游戏目录");
    return;
  }
  if (otherPatchInstalled.value) {
    message.warning("这个游戏已安装其它补丁（如翻译），请先在引擎页还原后再装编辑器桥");
    return;
  }
  const install = !bridgeInstalled.value;

  try {
    await usePopupWindowsDialog({
      title: install ? "安装编辑器桥" : "移除编辑器桥",
      width: 480,
      height: "auto",
      showClose: false,
      content: install
        ? "即将修改游戏目录：\n\n" +
          "+ 备份并替换游戏归档（Game.rgss3a，可能几十 MB）\n\n" +
          "安装后需要重启游戏才生效；游戏运行时编辑器会自动连接，\n" +
          "角色 / 物品 / 变量 / 开关 可读写（地图网格、控制台尚未实现）。\n\n" +
          "随时可以点同一个按钮还原。继续？"
        : "会用备份恢复游戏归档并删除安装清单。\n\n继续？",
    });
  } catch {
    return;
  }

  bridgeBusy.value = true;
  try {
    if (install) {
      const outDir = await defaultWorkDir(dir);
      const res = await invokeEnginePlugin<any>("vxace", "bridge", {
        gameDir: dir,
        outDir,
      });
      const art = res.result;
      if (!art?.plan) throw new Error("插件没有返回安装计划");
      // 手动安装：把 pluginId 写进计划，清单才能记住「这个补丁是谁装的」，
      // 通道判定（game_channel_probe/connect）靠它选 live 还是 process。
      // 不带 managedByHost：用户装的补丁不能被退出流程自动删掉。
      await installEnginePlan(dir, { ...art.plan, pluginId: "vxace" });
      message.success("编辑器桥已安装，重启游戏后生效", { duration: 6000 });
    } else {
      const rep = await restoreEnginePatch(dir);
      if (rep.restored) message.success("已移除编辑器桥");
      else message.info("没有找到安装记录");
    }
    await refreshBridgeState(dir);
  } catch (e) {
    message.error(`操作失败: ${e instanceof Error ? e.message : String(e)}`, {
      duration: 12000,
    });
  } finally {
    bridgeBusy.value = false;
  }
}

const engineTitle = computed(() => {
  const lines = engineEvidence.value.map((e) => `· ${e}`);
  if (!engineName.value && engineHint.value) lines.push(engineHint.value);
  return lines.length ? `判定依据：\n${lines.join("\n")}` : "";
});

async function detectEngine() {
  if (engineDetecting.value) return;
  // 优先看启动程序所在目录（Unity 的 UnityCrashHandler64.exe 总和 exe 同级），
  // 没选 exe 时回落到游戏根目录
  let dir = props.gameItem.origin.systemInfo.gamePath || "";
  const program = props.gameItem.origin.systemData.program;
  if (program) {
    dir = await dirname(program).catch(() => dir);
  }
  if (!dir) {
    engineName.value = "";
    engineEvidence.value = [];
    engineHint.value = "还没选择启动程序";
    return;
  }

  engineDetecting.value = true;
  try {
    const res = await resolveEngine(dir);
    if (res.matched) {
      engineName.value = res.displayName || res.engineId || "未知";
      engineId.value = res.engineId || "";
      engineEvidence.value = res.evidence ?? [];
      engineHint.value = "";
      void refreshBridgeState(dir);
    } else {
      engineName.value = "";
      engineEvidence.value = res.evidence ?? [];
      engineHint.value = res.reason || "没有插件认得这个目录";
    }
  } catch (e) {
    engineName.value = "";
    engineEvidence.value = [];
    engineHint.value = e instanceof Error ? e.message : String(e);
  } finally {
    engineDetecting.value = false;
  }
}


// JP时区为独立启动选项，不参与 cirno/vnr/ce 互斥组
// 开启后通过 jp_launcher.exe（调用 LocaleEmulator LeCreateProcess）以日语区域启动子进程
function toggleJpLocale() {
  const current = props.gameItem.origin.systemData.jpLocale;
  props.gameItem.operation.updateGameOrigin({
    systemData: { jpLocale: !current },
  });
}

// 阻止联网：与 JP 时区同为独立启动修饰项。
// 只是记住这个选择，真正建规则发生在启动时（需要一次管理员确认）。
function toggleBlockNetwork() {
  const current = props.gameItem.origin.systemData.blockNetwork;
  props.gameItem.operation.updateGameOrigin({
    systemData: { blockNetwork: !current },
  });
}

async function handleAddImage() {
  const result = await usePopupAddImage();
  if (result?.imageBase64) {
    const imagePath = await props.gameItem.operation.saveGameImages(
      result.imageBase64,
    );
    images.value.push({
      promise: getImageURL(imagePath),
      path: imagePath,
    });
  }
}

onMounted(() => {
  // 图片加载失败不应阻塞编辑器支持检测
  const reloadImages = () => {
    props.gameItem.operation.getGameImages().then((imgs) => {
      images.value = imgs;
    }).catch((e) => console.error("[GameDetails] 加载图片失败:", e));
  };
  reloadImages();
  // 隐私模式在设置页切换时，抽屉若仍开着也要立刻换图
  watch(privacyEpoch, reloadImages);
  // 检测游戏本体是否已被删除（Game/ 不存在或为空）
  props.gameItem.operation.refreshGameFilesDeleted().catch(() => {});
  // 抽屉打开时顺手识别引擎（只读目录，不动游戏文件）
  if (visible.value) void detectEngine();
});

watch(visible, (newVal) => {
  if (newVal) {
    void detectEngine();
    return;
  }
  close(null);
});

const isInfoEdit = ref(false);
const isEvaluateEdit = ref(false);
const editOrigin = ref(getDefaultOrigin());

function handleInfoEdit() {
  isInfoEdit.value = true;
  editOrigin.value = cloneDeep(props.gameItem.origin);
}

async function handleInfoSave() {
  isInfoEdit.value = false;
  const newOrigin: Partial<typeof editOrigin.value> = cloneDeep(
    editOrigin.value,
  );
  delete newOrigin.systemData;
  delete newOrigin.systemInfo;
  delete newOrigin.runInfo;
  props.gameItem.operation.updateGameOrigin(newOrigin);
}

function handleEvaluateEdit() {
  isEvaluateEdit.value = true;
  if (!isInfoEdit.value) {
    editOrigin.value = cloneDeep(props.gameItem.origin);
  }
}

async function handleEvaluateSave() {
  isEvaluateEdit.value = false;
  const newOrigin: Partial<typeof editOrigin.value> = cloneDeep(
    editOrigin.value,
  );
  delete newOrigin.systemData;
  delete newOrigin.systemInfo;
  delete newOrigin.runInfo;
  props.gameItem.operation.updateGameOrigin(newOrigin);
}

function onTypeChange(val: GameTypeKey) {
  editOrigin.value.type = val;
}

function onVoiceChange(val: VoiceKey) {
  editOrigin.value.voice = val;
}

function onChineseStatusChange(val: 0 | 1 | 2) {
  editOrigin.value.toChinese = {
    ...editOrigin.value.toChinese,
    status: val,
  };
  if (val === 1 && !editOrigin.value.toChinese?.progress) {
    editOrigin.value.toChinese = {
      ...editOrigin.value.toChinese,
      progress: 100,
    };
  }
}

const stats = computed(() => {
  const runTime = props.gameItem?.origin.runInfo.runTime || 0;
  const hours = Math.floor(runTime / 3600000);
  const minutes = Math.floor((runTime % 3600000) / 60000);
  return {
    runHours: hours,
    runMinutes: minutes,
    createTime: props.gameItem?.origin.systemInfo.createTime
      ? dayjs(
          normalizeTimestamp(props.gameItem.origin.systemInfo.createTime),
        ).format("YYYY-MM-DD")
      : "-",
    runCount: props.gameItem?.origin.runInfo.runCount || 0,
    lastRunTime: props.gameItem?.origin.runInfo.lastRunTime
      ? dayjs(
          normalizeTimestamp(props.gameItem.origin.runInfo.lastRunTime),
        ).format("YYYY-MM-DD HH:mm")
      : "从未运行",
  };
});

const evaluateView = computed(() => ({
  recommend: props.gameItem?.origin.evaluate.recommend || 0,
  gameplay: props.gameItem?.origin.evaluate.gameplay || 0,
  hires: props.gameItem?.origin.evaluate.hires || 0,
  guroLevel: props.gameItem?.origin.evaluate.guroLevel || 0,
  guroProportion: props.gameItem?.origin.evaluate.guroProportion || 0,
  gameTime: props.gameItem?.origin.evaluate.gameTime || 0,
}));

// 星评分字段配置：复用同一套 5 星渲染逻辑
const starRatingFields = [
  { key: "recommend", label: "game.evaluate.recommend" },
  { key: "gameplay", label: "game.evaluate.gameplay" },
  { key: "hires", label: "game.evaluate.hires" },
] as const;

function onStarClick(field: "recommend" | "gameplay" | "hires", value: number) {
  const current = editOrigin.value.evaluate[field];
  editOrigin.value.evaluate[field] = current === value ? 0 : value;
}
</script>

<template>
  <n-drawer
    @contextmenu="(e: any) => e.preventDefault()"
    v-model:show="visible"
    :width="960"
    :native-scrollbar="true"
    :content-style="{ overflow: 'visible', padding: '0' }"
  >
    <section
      class="galgame-details h-full relative overflow-hidden"
    >
      <!-- 背景装饰 -->
      <div
        class="bg-decoration fixed inset-0 pointer-events-none z-0 overflow-hidden"
      >
        <div class="stars absolute inset-0"></div>
        <div class="sakura absolute inset-0 overflow-hidden">
          <div class="petal" v-for="i in 8" :key="i"></div>
        </div>
        <div class="vignette absolute inset-0"></div>
      </div>

      <div class="detail-layout grid grid-cols-2 gap-4 relative z-1 p-4">
        <!-- 左侧：信息卡片 -->
        <div class="detail-left flex flex-col">
          <!-- 信息面板 -->
          <GameDetailsCard
            title="游戏信息"
            :is-edit="isInfoEdit"
            @edit="handleInfoEdit"
            @save="handleInfoSave"
            v-slot="{ isEdit }"
          >
            <div class="info-row flex justify-between items-center py-2">
              <span class="info-label">名称</span>
              <template v-if="isEdit">
                <input
                  v-model="editOrigin.name"
                  class="info-input w-44 bg-transparent border border-[var(--color-border-pink)] rounded px-2 py-0.5 text-xs text-right text-[var(--color-text-primary)] outline-none transition-colors hover:border-[var(--color-border-pink-hover)] focus:border-[var(--color-primary)]"
                />
              </template>
              <template v-else>
                <span class="info-value">{{
                  gameItem.origin.name || "未知游戏"
                }}</span>
              </template>
            </div>
            <div class="info-row flex justify-between items-center py-2">
              <span class="info-label">类型</span>
              <template v-if="isEdit">
                <Listbox
                  :model-value="editOrigin.type"
                  @update:model-value="(val: GameTypeKey) => onTypeChange(val)"
                >
                  <div class="relative">
                    <ListboxButton
                      class="relative w-28 rounded bg-transparent py-0.5 pl-2 pr-6 text-left text-xs text-[var(--color-text-primary)] cursor-pointer outline-none"
                    >
                      <span class="block truncate">{{
                        GAME_TYPE_MAP.get(editOrigin.type) || "选择游戏类型"
                      }}</span>
                      <svg
                        class="absolute right-1 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--color-secondary)]"
                        viewBox="0 0 20 20"
                        fill="currentColor"
                      >
                        <path
                          fill-rule="evenodd"
                          d="M10 3a.75.75 0 01.55.24l3.25 3.5a.75.75 0 11-1.1 1.02L10 4.852 7.3 7.76a.75.75 0 01-1.1-1.02l3.25-3.5A.75.75 0 0110 3z"
                        />
                      </svg>
                    </ListboxButton>
                    <transition
                      leave-active-class="transition duration-100 ease-in"
                      leave-from-class="opacity-100"
                      leave-to-class="opacity-0"
                    >
                      <ListboxOptions
                        class="absolute z-10 mt-1 max-h-60 w-full overflow-auto rounded-lg bg-[var(--color-bg-input)] border border-[var(--color-border-purple-4)] py-1 text-xs shadow-xl outline-none"
                      >
                        <ListboxOption
                          v-for="[key, label] in GAME_TYPE_MAP.entries()"
                          :key="key"
                          :value="key"
                          v-slot="{ active, selected }"
                        >
                          <li
                            :class="[
                              'relative cursor-pointer select-none py-1.5 pl-2 pr-9',
                              active
                                ? 'bg-[var(--color-bg-pink-active)] text-[var(--color-primary-light)]'
                                : 'text-[var(--color-text-primary)]',
                            ]"
                          >
                            <span
                              :class="[
                                'block truncate',
                                selected ? 'font-semibold' : '',
                              ]"
                              >{{ label }}</span
                            >
                            <span
                              v-if="selected"
                              class="absolute inset-y-0 right-0 flex items-center pr-2 text-[var(--color-primary)]"
                              >✓</span
                            >
                          </li>
                        </ListboxOption>
                      </ListboxOptions>
                    </transition>
                  </div>
                </Listbox>
              </template>
              <template v-else>
                <span class="info-value">{{
                  GAME_TYPE_MAP.get(gameItem.origin.type) || "暂定"
                }}</span>
              </template>
            </div>
            <div class="info-row flex justify-between items-center py-2">
              <span class="info-label">汉化状态</span>
              <template v-if="isEdit">
                <Listbox
                  :model-value="editOrigin.toChinese?.status ?? 0"
                  @update:model-value="(val: 0 | 1 | 2) => onChineseStatusChange(val)"
                >
                  <div class="relative">
                    <ListboxButton
                      class="relative w-24 rounded bg-transparent py-0.5 pl-2 pr-6 text-left text-xs text-[var(--color-text-primary)] cursor-pointer outline-none"
                    >
                      <span class="block truncate">{{
                        { 0: '未汉化', 1: '已汉化', 2: '原生' }[editOrigin.toChinese?.status ?? 0]
                      }}</span>
                      <svg
                        class="absolute right-1 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--color-secondary)]"
                        viewBox="0 0 20 20" fill="currentColor"
                      ><path fill-rule="evenodd" d="M10 3a.75.75 0 01.55.24l3.25 3.5a.75.75 0 11-1.1 1.02L10 4.852 7.3 7.76a.75.75 0 01-1.1-1.02l3.25-3.5A.75.75 0 0110 3z"/></svg>
                    </ListboxButton>
                    <transition leave-active-class="transition duration-100 ease-in" leave-from-class="opacity-100" leave-to-class="opacity-0">
                      <ListboxOptions
                        class="absolute z-10 mt-1 w-full overflow-auto rounded-lg bg-[var(--color-bg-input)] border border-[var(--color-border-purple-4)] py-1 text-xs shadow-xl outline-none"
                      >
                        <ListboxOption v-for="[val, label] in [[0,'未汉化'],[1,'已汉化'],[2,'原生']]" :key="val" :value="val" v-slot="{ active, selected }">
                          <li :class="['relative cursor-pointer select-none py-1.5 pl-2 pr-9', active ? 'bg-[var(--color-bg-pink-active)] text-[var(--color-primary-light)]' : 'text-[var(--color-text-primary)]']">
                            <span :class="['block', selected ? 'font-semibold' : '']">{{ label }}</span>
                            <span v-if="selected" class="absolute inset-y-0 right-0 flex items-center pr-2 text-[var(--color-primary)]">✓</span>
                          </li>
                        </ListboxOption>
                      </ListboxOptions>
                    </transition>
                  </div>
                </Listbox>
              </template>
              <template v-else>
                <span class="info-value">{{
                  { 0: '未汉化', 1: '已汉化', 2: '原生' }[gameItem?.origin.toChinese?.status ?? 0] ?? '未汉化'
                }}</span>
              </template>
            </div>
            <template v-if="(isEdit ? editOrigin.toChinese?.status : gameItem?.origin.toChinese?.status) === 1">
              <div class="info-row flex justify-between items-center py-2">
                  <span class="info-label">汉化进度</span>
                  <ProgressBar
                    :model-value="isEdit ? (editOrigin.toChinese?.progress || 0) : (gameItem?.origin.toChinese?.progress || 0)"
                    :max="100"
                    :segments="10"
                    :disabled="!isEdit"
                    @update:model-value="(val: number) => editOrigin.toChinese = { ...editOrigin.toChinese, progress: val }"
                  />
                </div>
              <div class="info-row flex justify-between items-center py-2">
                <span class="info-label">机翻</span>
                <template v-if="isEdit">
                  <Switch
                    :model-value="editOrigin.toChinese?.mechanical || false"
                    @update:model-value="(val: boolean) => editOrigin.toChinese = { ...editOrigin.toChinese, mechanical: val }"
                    :class="[
                      (editOrigin.toChinese?.mechanical || false) ? 'bg-[rgba(147,112,219,0.5)]' : 'bg-white/10',
                      'relative inline-flex h-5 w-9 items-center rounded-full transition-colors duration-200 focus:outline-none cursor-pointer',
                    ]"
                  >
                    <span
                      :class="[
                        (editOrigin.toChinese?.mechanical || false) ? 'translate-x-[18px]' : 'translate-x-[2px]',
                        'inline-block h-4 w-4 rounded-full bg-white transition-transform duration-200',
                      ]"
                    />
                  </Switch>
                </template>
                <template v-else>
                  <span class="info-value">{{
                    gameItem?.origin.toChinese?.mechanical ? "是" : "否"
                  }}</span>
                </template>
              </div>
            </template>
            <div class="info-row flex justify-between items-center py-2">
              <span class="info-label">语音</span>
              <template v-if="isEdit">
                <Listbox
                  :model-value="editOrigin.voice"
                  @update:model-value="(val: VoiceKey) => onVoiceChange(val)"
                >
                  <div class="relative min-w-[80px]">
                    <ListboxButton
                      class="relative w-24 rounded bg-transparent py-0.5 pl-2 pr-6 text-left text-xs text-[var(--color-text-primary)] cursor-pointer outline-none"
                    >
                      <span class="block truncate">{{
                        VOICE_MAP.get(editOrigin.voice) || "选择"
                      }}</span>
                      <svg
                        class="absolute right-1 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--color-secondary)]"
                        viewBox="0 0 20 20"
                        fill="currentColor"
                      >
                        <path
                          fill-rule="evenodd"
                          d="M10 3a.75.75 0 01.55.24l3.25 3.5a.75.75 0 11-1.1 1.02L10 4.852 7.3 7.76a.75.75 0 01-1.1-1.02l3.25-3.5A.75.75 0 0110 3z"
                        />
                      </svg>
                    </ListboxButton>
                    <transition
                      leave-active-class="transition duration-100 ease-in"
                      leave-from-class="opacity-100"
                      leave-to-class="opacity-0"
                    >
                      <ListboxOptions
                        class="absolute z-10 mt-1 max-h-60 w-full overflow-auto rounded-lg bg-[var(--color-bg-input)] border border-[var(--color-border-purple-4)] py-1 text-xs shadow-xl outline-none"
                      >
                        <ListboxOption
                          v-for="[key, label] in VOICE_MAP.entries()"
                          :key="key"
                          :value="key"
                          v-slot="{ active, selected }"
                        >
                          <li
                            :class="[
                              'relative cursor-pointer select-none py-1.5 pl-2 pr-9',
                              active
                                ? 'bg-[var(--color-bg-pink-active)] text-[var(--color-primary-light)]'
                                : 'text-[var(--color-text-primary)]',
                            ]"
                          >
                            <span
                              :class="[
                                'block truncate',
                                selected ? 'font-semibold' : '',
                              ]"
                              >{{ label }}</span
                            >
                            <span
                              v-if="selected"
                              class="absolute inset-y-0 right-0 flex items-center pr-2 text-[var(--color-primary)]"
                              >✓</span
                            >
                          </li>
                        </ListboxOption>
                      </ListboxOptions>
                    </transition>
                  </div>
                </Listbox>
              </template>
              <template v-else>
                <span class="info-value">{{
                  VOICE_MAP.get(gameItem?.origin.voice) || "无"
                }}</span>
              </template>
            </div>
            <div
              class="info-row flex justify-between items-center py-2"
              v-if="gameItem?.origin.tags?.length"
            >
              <span class="info-label">标签</span>
              <div class="tags flex gap-1.5 flex-wrap">
                <span
                  v-for="tag in gameItem.origin.tags"
                  :key="tag"
                  class="tag-item inline-flex items-center rounded bg-[var(--color-bg-purple-subtle)] border border-[var(--color-border-purple-3)] px-2 py-0.5 text-[10px] text-[var(--color-text-primary)]"
                >
                  {{ tag }}
                </span>
              </div>
            </div>
            <div class="info-row flex justify-between items-center py-2">
              <span class="info-label">游玩进度</span>
              <ProgressBar
                :model-value="isEdit ? (editOrigin.user?.progress || 0) : (gameItem?.origin.user?.progress || 0)"
                :max="100"
                :segments="10"
                :disabled="!isEdit"
                @update:model-value="(val: number) => editOrigin.user = { ...editOrigin.user, progress: val }"
              />
            </div>
            <div class="info-row flex justify-between items-center py-2">
              <span class="info-label">运行时长</span>
              <span class="info-value">{{ stats.runHours }} 小时 {{ stats.runMinutes }} 分钟</span>
            </div>
            <div class="info-row flex justify-between items-center py-2">
              <span class="info-label">运行次数</span>
              <span class="info-value">{{ stats.runCount }} 次</span>
            </div>
            <div class="info-row flex justify-between items-center py-2">
              <span class="info-label">创建时间</span>
              <span class="info-value">{{ stats.createTime }}</span>
            </div>
            <div class="info-row flex justify-between items-center py-2">
              <span class="info-label">最后运行</span>
              <span class="info-value">{{ stats.lastRunTime }}</span>
            </div>
          </GameDetailsCard>

          <!-- 评价面板 -->
          <GameDetailsCard
            :title="$t('game.evaluate.title')"
            :is-edit="isEvaluateEdit"
            @edit="handleEvaluateEdit"
            @save="handleEvaluateSave"
            v-slot="{ isEdit }"
          >
            <div
              v-for="field in starRatingFields"
              :key="field.key"
              class="info-row flex justify-between items-center py-2"
            >
              <span class="info-label">{{ $t(field.label) }}</span>
              <div class="flex items-center gap-0.5">
                <template v-for="i in 5" :key="i">
                  <svg
                    class="star-icon"
                    :class="[
                      i <= (isEdit ? editOrigin.evaluate[field.key] : evaluateView[field.key])
                        ? 'star-filled'
                        : 'star-empty',
                      isEdit ? 'cursor-pointer' : '',
                    ]"
                    viewBox="0 0 24 24"
                    @click="isEdit && onStarClick(field.key, i)"
                  >
                    <path
                      d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"
                    />
                  </svg>
                </template>
              </div>
            </div>
            <div class="info-row flex justify-between items-center py-2">
              <span class="info-label">{{
                $t("game.evaluate.guro_level")
              }}</span>
              <ProgressBar
                :model-value="isEdit ? editOrigin.evaluate.guroLevel : evaluateView.guroLevel"
                :max="10"
                :segments="10"
                :disabled="!isEdit"
                suffix=""
                @update:model-value="(val: number) => editOrigin.evaluate.guroLevel = val"
              />
            </div>
            <div class="info-row flex justify-between items-center py-2">
              <span class="info-label">{{
                $t("game.evaluate.guro_proportion")
              }}</span>
              <ProgressBar
                :model-value="isEdit ? editOrigin.evaluate.guroProportion : evaluateView.guroProportion"
                :max="100"
                :segments="10"
                :disabled="!isEdit"
                @update:model-value="(val: number) => editOrigin.evaluate.guroProportion = val"
              />
            </div>
            <div class="info-row flex justify-between items-center py-2">
              <span class="info-label">{{
                $t("game.evaluate.game_time")
              }}</span>
              <div class="flex items-center gap-1">
                <template v-if="isEdit">
                  <input
                    type="number"
                    min="0"
                    :value="editOrigin.evaluate.gameTime"
                    @input="
                      (e: any) =>
                        (editOrigin.evaluate.gameTime = Number(
                          (e.target as HTMLInputElement).value,
                        ))
                    "
                    class="game-time-input w-16 bg-transparent border border-[var(--color-border-pink)] rounded px-2 py-0.5 text-xs text-right text-[var(--color-text-primary)] outline-none transition-colors hover:border-[var(--color-border-pink-hover)] focus:border-[var(--color-primary)]"
                  />
                </template>
                <template v-else>
                  <span class="info-value">{{ evaluateView.gameTime }}</span>
                </template>
                <span class="info-label">{{
                  $t("game.evaluate.unit_hour")
                }}</span>
              </div>
            </div>
          </GameDetailsCard>
        </div>
        <!-- 右侧：标题 + CG + 启动 -->
        <div class="detail-right flex flex-col">
          <header class="game-header relative z-2 flex items-center justify-center">
            <div class="title-decoration left flex-1 h-0.5"></div>
            <div class="title-box text-center px-5">
              <h1 class="game-title">{{ gameItem.origin.name || "未知游戏" }}</h1>
            </div>
            <div class="title-decoration right flex-1 h-0.5"></div>
          </header>
          <div v-if="images.length" class="cg-showcase relative z-1 p-5 mt-0">
            <Carousel />
          </div>
          <div class="action-launcher-block relative z-1 mx-5">
            <div class="action-buttons flex justify-center gap-4 p-4 pb-2">
              <div
                class="btn-container start"
                @click="handleStartProgram"
                :class="{ disabled: programRunning || filesDeleted }"
              >
                <div class="btn-shine"></div>
                <span class="btn-text">{{ startButtonText }}</span>
              </div>
              <div class="btn-container image" @click="handleAddImage">
                <span class="btn-text">CG</span>
              </div>
              <div class="btn-container exe" @click="handleSelectExe">
                <span class="btn-text">EXE</span>
              </div>
            </div>
            <div
              class="launcher-config flex items-center justify-center gap-4 pb-2 px-5"
            >
              <span
                class="config-label text-xs text-[var(--color-text-muted-2)]"
                >{{ $t("game.action.launcher_group") }}</span
              >
              <div class="flex gap-3">
                <CheckTag
                  :model-value="!!gameItem.origin.systemData.vnr"
                  disabled
                  :label="$t('game.action.launcher_vnr')"
                  :badge="$t('game.action.launcher_not_implemented')"
                />
                <CheckTag
                  :model-value="!!gameItem.origin.systemData.ce"
                  :label="$t('game.action.launcher_ce')"
                  @update:model-value="toggleCe"
                />
                <CheckTag
                  action
                  icon="⛭"
                  label="插件"
                  title="查看应用架构与插件能力"
                  @activate="openArchitecture"
                />
              </div>
            </div>
            <div
              class="launcher-config flex items-center justify-center gap-4 pb-2 px-5"
            >
              <span
                class="config-label text-xs text-[var(--color-text-muted-2)]"
                >{{ $t("game.action.option_group") }}</span
              >
              <div class="flex gap-3">
                <CheckTag
                  :model-value="!!gameItem.origin.systemData.jpLocale"
                  :title="$t('game.action.option_jp_locale_desc')"
                  :label="$t('game.action.option_jp_locale')"
                  @update:model-value="toggleJpLocale()"
                />
                <CheckTag
                  :model-value="!!gameItem.origin.systemData.blockNetwork"
                  :title="$t('game.action.option_net_block_desc')"
                  :label="$t('game.action.option_net_block')"
                  @update:model-value="toggleBlockNetwork()"
                />
              </div>
            </div>
            <!-- 引擎：启动选项下方只读展示，检测结果与「应用架构」页同源 -->
            <div
              class="launcher-config flex items-center justify-center gap-4 pb-4 px-5"
            >
              <span
                class="config-label text-xs text-[var(--color-text-muted-2)]"
                >引擎</span
              >
              <span
                class="engine-name text-xs"
                :class="{ 'engine-muted': engineDetecting || !engineName }"
                :title="engineTitle"
                >{{ engineDetecting ? "检测中…" : engineName || "未识别" }}</span
              >
              <CheckTag
                v-if="engineIsRgss"
                action
                :disabled="bridgeBusy"
                :label="bridgeInstalled ? '移除编辑器桥' : '启用编辑器'"
                :title="
                  otherPatchInstalled
                    ? '已安装其它补丁，请先还原'
                    : '写入运行时桥：角色 / 物品 / 变量 / 开关可读写（重启游戏生效）'
                "
                @activate="toggleBridge"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  </n-drawer>
</template>

<style lang="scss" scoped>
.galgame-details {
  height: 100%;
  position: relative;
  overflow: hidden;
  background: linear-gradient(
    180deg,
    #0a0a12 0%,
    #12121f 30%,
    #1a1a2e 60%,
    #0f0f1a 100%
  );
  color: var(--color-text-primary);
}

.bg-decoration {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 0;
  overflow: hidden;
}

.stars {
  position: absolute;
  inset: 0;
  background-image:
    radial-gradient(2px 2px at 20px 30px, #fff, transparent),
    radial-gradient(
      2px 2px at 40px 70px,
      rgba(255, 255, 255, 0.8),
      transparent
    ),
    radial-gradient(1px 1px at 90px 40px, #fff, transparent),
    radial-gradient(
      2px 2px at 160px 120px,
      rgba(255, 255, 255, 0.9),
      transparent
    ),
    radial-gradient(1px 1px at 230px 80px, #fff, transparent),
    radial-gradient(
      2px 2px at 300px 150px,
      rgba(255, 255, 255, 0.7),
      transparent
    ),
    radial-gradient(1px 1px at 380px 60px, #fff, transparent),
    radial-gradient(
      2px 2px at 450px 200px,
      rgba(255, 255, 255, 0.8),
      transparent
    );
  background-size: 500px 300px;
  animation: twinkle 8s ease-in-out infinite;
}

@keyframes twinkle {
  0%,
  100% {
    opacity: 0.6;
  }
  50% {
    opacity: 1;
  }
}

.sakura {
  position: absolute;
  inset: 0;
  overflow: hidden;
}

.petal {
  position: absolute;
  width: 12px;
  height: 12px;
  background: linear-gradient(
    135deg,
    var(--color-primary-light) 0%,
    var(--color-primary) 100%
  );
  border-radius: 50% 0 50% 50%;
  opacity: 0.4;
  animation: fall linear infinite;

  &:nth-child(1) {
    left: 10%;
    animation-duration: 15s;
    animation-delay: 0s;
  }
  &:nth-child(2) {
    left: 25%;
    animation-duration: 18s;
    animation-delay: 2s;
  }
  &:nth-child(3) {
    left: 40%;
    animation-duration: 12s;
    animation-delay: 4s;
  }
  &:nth-child(4) {
    left: 55%;
    animation-duration: 20s;
    animation-delay: 1s;
  }
  &:nth-child(5) {
    left: 70%;
    animation-duration: 16s;
    animation-delay: 3s;
  }
  &:nth-child(6) {
    left: 85%;
    animation-duration: 14s;
    animation-delay: 5s;
  }
  &:nth-child(7) {
    left: 5%;
    animation-duration: 17s;
    animation-delay: 6s;
  }
  &:nth-child(8) {
    left: 60%;
    animation-duration: 19s;
    animation-delay: 7s;
  }
}

@keyframes fall {
  0% {
    transform: translateY(-20px) rotate(0deg);
    opacity: 0;
  }
  10% {
    opacity: 0.4;
  }
  90% {
    opacity: 0.4;
  }
  100% {
    transform: translateY(600px) rotate(360deg);
    opacity: 0;
  }
}

.vignette {
  position: absolute;
  inset: 0;
  background: radial-gradient(
    ellipse at center,
    transparent 40%,
    rgba(0, 0, 0, 0.6) 100%
  );
}

.cg-showcase {
  position: relative;
  z-index: 1;
  padding: 20px;
  margin-top: 0;

  :deep(.carousel-stage) {
    position: relative;
  }

  :deep(.carousel-slide .card-cover) {
    width: 100%;
    height: auto;
    aspect-ratio: 16/10;
    object-fit: cover;
    border-radius: 0;
    box-shadow:
      0 0 30px rgba(255, 182, 193, 0.3),
      0 0 60px rgba(147, 112, 219, 0.2);
  }

  :deep(.custom-dots .card-cover) {
    width: 100%;
    height: auto;
    aspect-ratio: 16/10;
    object-fit: cover;
    border-radius: 0;
  }

  :deep(.custom-dots) {
    position: relative;
  }

  :deep(.dots-polygon) {
    position: absolute;
    width: 30%;
    left: 0;
    right: 0;
    margin: 0 auto;
    transform: translateY(-100%);
  }

  :deep(.dots-border) {
    position: absolute;
    width: 100%;
    height: 100%;
    outline: 2px solid var(--color-primary);
    border-radius: 0;
    pointer-events: none;
  }

  :deep(.cg-frame) {
    position: absolute;
    width: 40px;
    height: 40px;
    border: 3px solid;
    border-image: linear-gradient(
        135deg,
        var(--color-primary),
        var(--color-secondary)
      )
      1;
    pointer-events: none;
  }

  :deep(.cg-frame.frame-tl) {
    top: 0;
    left: 0;
    border-right: none;
    border-bottom: none;
  }

  :deep(.cg-frame.frame-tr) {
    top: 0;
    right: 0;
    border-left: none;
    border-bottom: none;
  }

  :deep(.cg-frame.frame-bl) {
    bottom: 0;
    left: 0;
    border-right: none;
    border-top: none;
  }

  :deep(.cg-frame.frame-br) {
    bottom: 0;
    right: 0;
    border-left: none;
    border-top: none;
  }
}

.game-header {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px 20px;
  gap: 16px;
}

.title-decoration {
  flex: 1;
  height: 2px;
  background: linear-gradient(
    90deg,
    transparent,
    var(--color-primary),
    transparent
  );

  &.right {
    background: linear-gradient(
      90deg,
      transparent,
      var(--color-secondary),
      transparent
    );
  }
}

.title-box {
  text-align: center;
  padding: 0 20px;
}

.game-title {
  font-size: 28px;
  font-weight: 700;
  margin: 0;
  background: linear-gradient(
    135deg,
    var(--color-primary-light) 0%,
    var(--color-primary) 50%,
    var(--color-secondary) 100%
  );
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  text-shadow: 0 0 30px rgba(255, 143, 163, 0.5);
  letter-spacing: 4px;
}

.action-launcher-block {
  position: relative;
  z-index: 2;
  margin: 0 20px;
  background: linear-gradient(
    135deg,
    var(--color-bg-input),
    var(--color-bg-panel)
  );
  border: 1px solid var(--color-border-purple-3);
  border-radius: 8px;
  overflow: hidden;
}

.action-buttons {
  display: flex;
  justify-content: center;
  gap: 16px;
  padding: 16px 20px 8px;
}

.btn-container {
  position: relative;
  height: 44px;
  padding: 0 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(
    135deg,
    var(--color-border-purple-3),
    var(--color-bg-pink-active)
  );
  border: 1px solid var(--color-border-pink);
  border-radius: 4px;
  cursor: pointer;
  overflow: hidden;
  transition: all 0.3s ease;

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 4px 20px var(--color-shadow-pink-strong);
    border-color: var(--color-border-pink-hover);
  }

  &.start {
    background: linear-gradient(
      135deg,
      var(--color-primary),
      var(--color-secondary)
    );
    border-color: var(--color-primary);
    padding: 0 32px;

    .btn-shine {
      position: absolute;
      top: 0;
      left: -100%;
      width: 100%;
      height: 100%;
      background: linear-gradient(
        90deg,
        transparent,
        rgba(255, 255, 255, 0.3),
        transparent
      );
      animation: shine 3s infinite;
    }
  }

  &.disabled {
    opacity: 0.6;
    cursor: not-allowed;
    &:hover {
      transform: none;
      box-shadow: none;
    }
  }
}

@keyframes shine {
  0% {
    left: -100%;
  }
  50%,
  100% {
    left: 100%;
  }
}

.btn-text {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text-white);
  letter-spacing: 2px;
  text-shadow: 0 0 10px rgba(255, 255, 255, 0.5);
}

.info-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 0;
  border-bottom: 1px solid var(--color-border-purple);

  &:last-child {
    border-bottom: none;
  }
}

.info-label {
  font-size: 12px;
  color: var(--color-text-muted-2);
}

.info-value {
  font-size: 12px;
  color: var(--color-text-primary);
}

/* 启动区底部的引擎展示：名字可能很长（RPG Maker VX Ace 之类），单行省略 */
.engine-name {
  color: var(--color-text-primary);
  max-width: 260px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 引擎的弱化态：检测中 / 未识别 */
.engine-muted {
  color: var(--color-text-muted-2);
}

.info-input {
  width: 160px;
  background: transparent;
  border: 1px solid var(--color-border-pink);
  border-radius: 4px;
  padding: 2px 8px;
  font-size: 12px;
  text-align: right;
  color: var(--color-text-primary);
  outline: none;
  transition: border-color 0.2s ease;

  &:hover {
    border-color: var(--color-border-pink-hover);
  }

  &:focus {
    border-color: var(--color-primary);
  }
}

.tags {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.tag-item {
  background: var(--color-bg-purple-subtle) !important;
  border: 1px solid var(--color-border-purple-3) !important;
  font-size: 10px !important;
}

.launcher-config {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding: 12px 20px 16px;

  .config-label {
    color: var(--color-text-muted-2);
    font-size: 12px;
  }
}

/* 启动器选项统一用 CheckTag（样式已内置在组件里） */

.star-icon {
  width: 20px;
  height: 20px;
  transition:
    transform 0.15s ease,
    opacity 0.15s ease;
}

.star-filled {
  position: relative;

  path {
    fill: var(--color-primary);
    stroke: var(--color-primary);
    stroke-width: 0.5;
  }
}

.star-empty {
  path {
    fill: none;
    stroke: var(--color-text-muted);
    stroke-width: 1;
  }

  &:hover path {
    stroke: var(--color-primary-light);
  }
}

.level-bar {
  display: flex;
  gap: 2px;
}

.bar-segment {
  width: 8px;
  height: 10px;
  border-radius: 1px;
  transition:
    background-color 0.15s ease,
    opacity 0.15s ease;
}

.bar-filled {
  background: linear-gradient(
    180deg,
    var(--color-primary),
    var(--color-primary-deep)
  );
  box-shadow: 0 0 4px var(--color-shadow-pink);
}

.bar-empty {
  background: var(--color-border-purple);

  &:hover {
    background: var(--color-border-purple-3);
  }
}

.game-time-input {
  width: 64px;
  background: transparent;
  border: 1px solid var(--color-border-pink);
  border-radius: 4px;
  padding: 2px 8px;
  font-size: 12px;
  text-align: right;
  color: var(--color-text-primary);
  outline: none;
  transition: border-color 0.2s ease;

  &:hover {
    border-color: var(--color-border-pink-hover);
  }

  &:focus {
    border-color: var(--color-primary);
  }

  &::-webkit-outer-spin-button,
  &::-webkit-inner-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }

  &[type="number"] {
    -moz-appearance: textfield;
  }
}

.detail-layout {
  display: grid;
  grid-template-columns: 1fr 1fr;
  grid-template-rows: minmax(0, 1fr);
  gap: 16px;
  position: relative;
  z-index: 1;
  padding: 16px;
  height: 100%;
}

.detail-left {
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;

  > :deep(*) {
    flex-shrink: 0;
  }

  :deep(.game-details-card) {
    margin: 0 0 12px 0;
  }
}

.detail-right {
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;

  > :deep(*) {
    flex-shrink: 0;
  }

  .game-header {
    padding: 8px 12px;
    margin-bottom: 8px;
  }

  .game-title {
    font-size: 22px;
    letter-spacing: 2px;
  }

  .cg-showcase {
    padding: 12px;
    margin: 0;
  }

  .action-launcher-block {
    margin: 8px 0 0 0;
  }
}
</style>