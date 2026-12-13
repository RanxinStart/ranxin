<script lang="tsx" setup>
import { useMapOptions } from "@/hooks/useMapOptions";
import addGames from "./utils/addGames";
import { getGameList } from "./utils/getGameList";
import { useI18n } from "vue-i18n";
import { usePromiseTimeout } from "@/hooks/usePromiseTimeout";
import { usePopupGameDetails } from "@/popup/Drawer/GameDetails/GameDetails";
import { usePopupContextMenu } from "@/popup/Popup/ContextMenu";
import { usePopupWindowsDialog } from "@/popup/Popup/WindowsDialog";
import systemConfig from "@/utils/class/SystemConfig/SystemConfig";
import defaultCover from "@/assets/images/default_cover.png";
import { openPath } from "@/rust/fs";
import { listen, TauriEvent, UnlistenFn } from "@tauri-apps/api/event";
import RImage from "@/components/Image/Image.vue";
import { GameItem } from "./class/GameItem";
import { TLoaderImage } from "./class/GameItemOperation";
import { GameList, GameSortType } from "./class/GameList";
import { useWeakMap } from "@/hooks/useWeakMap";
import { useLocalStorage } from "@vueuse/core";
import { GAME_TYPE_MAP, GameTypeKey } from "@/model/GameEnum";
import LoadingContainer from "@/components/LoadingContainer/LoadingContainer.vue";
import {
  Listbox,
  ListboxButton,
  ListboxOptions,
  ListboxOption,
} from "@headlessui/vue";
import { useMessage } from "naive-ui";
import { privacyEpoch } from "@/utils/privacy";

// ─── tailwindStyle ───────────────────────────────────────────────────────────
// 只提取出现 3 次或以上的复用样式
const tailwindStyle = {
  // 卡片 - 四角装饰核心部分（4 个角复用）
  cornerMark: "absolute w-5 h-5 opacity-50 transition-opacity-300",
} as const;

const message = useMessage();

const { getValue, delValue } = useWeakMap<GameItem, TLoaderImage>(
  async (gameItem) => {
    const result = await gameItem.operation.getGameImages(1, true);
    return result[0];
  },
);

// 封面缓存
const coverCache = new WeakMap<GameItem, TLoaderImage>();

const CardItem = (props: { gameItem: GameItem }) => {
  const cover = ref<TLoaderImage>();

  if (!coverCache.has(props.gameItem)) {
    getValue(props.gameItem)
      .then((v) => {
        if (v) {
          cover.value = v;
          coverCache.set(props.gameItem, v);
        }
      })
      .catch(() => {});
  } else {
    cover.value = coverCache.get(props.gameItem);
  }

  // 隐私模式切换后重新取图：epoch 会改变缓存 key，这里只需要重新拉一次
  watch(privacyEpoch, async () => {
    coverCache.delete(props.gameItem);
    const v = await getValue(props.gameItem);
    if (v) {
      cover.value = v;
      coverCache.set(props.gameItem, v);
    }
  });

  const runCount = props.gameItem?.origin?.runInfo?.runCount || 0;
  const gameType = GAME_TYPE_MAP.get(props.gameItem.origin.type) || "未设定";
  const hasVoice = props.gameItem.origin.voice;
  const tags = props.gameItem?.origin?.tags?.slice(0, 2) || [];

  const cardClass = [
    "relative overflow-visible rounded border transition-all duration-350 cursor-pointer",
    "bg-gradient-to-b from-[rgba(20,18,30,0.98)] to-[rgba(12,12,20,0.99)]",
    "border-[var(--color-border-pink)]",
    "hover:border-[var(--color-border-pink-hover)]",
    "hover:shadow-[0_8px_30px_rgba(0,0,0,0.4),0_0_20px_var(--color-shadow-pink)]",
    props.gameItem.isKeyword.value && "border-pulse",
  ].filter(Boolean);

  return (
    <div class={cardClass}>
      {/* 封面CG */}
      <div class="relative overflow-hidden h-[150px]">
        <RImage
          class="w-full h-[150px] object-cover block transition-transform duration-400 card-cover"
          src={cover.value?.promise}
          defaultSrc={defaultCover}
        />
        <div
          class={[
            tailwindStyle.cornerMark,
            "top-1.5 left-1.5 border-t-2 border-l-2 border-[var(--color-primary)]",
          ]}
        ></div>
        <div
          class={[
            tailwindStyle.cornerMark,
            "top-1.5 right-1.5 border-t-2 border-r-2 border-[var(--color-secondary)]",
          ]}
        ></div>
        <div
          class={[
            tailwindStyle.cornerMark,
            "bottom-1.5 left-1.5 border-b-2 border-l-2 border-[var(--color-secondary)]",
          ]}
        ></div>
        <div
          class={[
            tailwindStyle.cornerMark,
            "bottom-1.5 right-1.5 border-b-2 border-r-2 border-[var(--color-primary)]",
          ]}
        ></div>
      </div>

      {/* 对话框风格的信息区 */}
      <div class="p-[10px_12px_15px] bg-gradient-to-b from-[rgba(30,25,45,0.6)] to-[rgba(20,18,30,0.8)] border-t border-t-[var(--color-border-purple)]">
        <div class="flex items-center justify-center gap-2.5 mb-3 pb-2.5 border-b border-b-[var(--color-bg-pink-subtle)]">
          <span
            class="text-sm text-[var(--color-primary)]"
            style="opacity: 0.6"
          >
            ✿
          </span>
          <span class="text-base font-semibold text-[var(--color-primary-light)] tracking-wide text-center max-w-[200px] overflow-hidden text-ellipsis whitespace-nowrap shadow-[0_0_10px_var(--color-shadow-pink)]">
            {props.gameItem.origin.name}
          </span>
          <span
            class="text-sm text-[var(--color-primary)]"
            style="opacity: 0.6"
          >
            ✿
          </span>
        </div>

        <div class="flex flex-col gap-2">
          <div class="flex flex-wrap items-center gap-0 my-0.5 min-h-[18px] leading-relaxed">
            <span class="text-[11px] text-[var(--color-primary)] font-medium tracking-wide">
              {gameType}
            </span>
            {tags.map((item: string) => (
              <span key={item} class="flex items-center">
                <span
                  class="text-[8px] text-[var(--color-secondary)]"
                  style="opacity: 0.4; margin: 0 5px"
                >
                  ◇
                </span>
                <span class="text-[11px] text-[var(--color-text-muted-3)] tracking-wide">
                  {item}
                </span>
              </span>
            ))}
          </div>
          <div class="flex items-center gap-2.5 text-sm leading-relaxed">
            <span
              class="text-[12px] text-[var(--color-secondary)]"
              style="opacity: 0.8; min-width: 45px; letter-spacing: 0.05em"
            >
              语音
            </span>
            <span class="text-[12px] text-[var(--color-secondary-light)]">
              {hasVoice || "无语音"}
            </span>
          </div>
          <div class="flex items-center gap-2.5 text-sm leading-relaxed">
            <span
              class="text-[12px] text-[var(--color-secondary)]"
              style="opacity: 0.8; min-width: 45px; letter-spacing: 0.05em"
            >
              游玩
            </span>
            <span class="font-medium" style="color: rgba(232,232,240,0.85)">
              {runCount} 次
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

const gameList = new GameList();
const gameListRef = gameList.itemsRef;
const searchText = ref("");
const searchInputRef = ref<HTMLInputElement>();
const BATCH_SIZE = 20;
const displayedItems = ref<GameItem[]>([]);
const listContainerRef = ref<HTMLElement>();

let isUpdating = false;
function updateDisplayedItems() {
  const currentLength = displayedItems.value.length;
  const totalLength = gameListRef.value.length;
  if (currentLength >= totalLength) return;
  if (isUpdating) return;
  isUpdating = true;
  displayedItems.value = gameListRef.value.slice(0, currentLength + BATCH_SIZE);
  isUpdating = false;
}

function handleScroll(e: Event) {
  const target = e.target as HTMLElement;
  const scrollBottom =
    target.scrollHeight - target.scrollTop - target.clientHeight;
  if (scrollBottom < 300) {
    updateDisplayedItems();
  }
}

watch(
  gameListRef,
  (newList) => {
    displayedItems.value = newList.slice(0, BATCH_SIZE);
  },
  { immediate: true },
);

async function loadList() {
  try {
    const { promise: resPromise } = usePromiseTimeout(getGameList(), 5000);
    const res = await resPromise;
    gameList.clear();
    gameList.addItems(res);
  } catch (error) {
    console.log(error);
  }
}

const { t } = useI18n();

const { map: menuMap, options: menuOptions } = useMapOptions();
menuMap.set("add", {
  label: t("game.menu.add_game"),
  async click() {
    const list = await addGames();
    if (Array.isArray(list)) {
      list.forEach(async (item) => {
        const gameItem = await GameItem.create({
          folderPath: item.folderPath,
          initPromise: item.promise,
        });
        gameList.addItem(gameItem);
        await item?.promise;
        await gameItem.reloadOrigin();
      });
    }
  },
});

function handelToDetail(item: GameItem) {
  usePopupGameDetails({
    gameItem: item,
  }).finally(async () => {
    delValue(item);
    coverCache.delete(item);
  });
}

const gameFolder = ref("");
async function initGetGameFolder() {
  gameFolder.value = await systemConfig.getConfig("gameFolder");
  if (gameFolder.value) {
    loadList();
  }
}

async function handleChooseGameFolder() {
  const success = await systemConfig.chooseGameFolder();
  if (success) {
    gameFolder.value = await systemConfig.getConfig("gameFolder");
    loadList();
  }
}

async function handleDeleteGame(item: GameItem) {
  try {
    await usePopupWindowsDialog({
      width: "400px",
      content: (
        <div>
          <h3>
            <span>确认删除游戏</span>
            <b class="text-theme">{item.origin.name}</b>
            <span>吗？</span>
          </h3>
          <h3>
            <span>游戏文件夹：</span>
            <b class="text-theme">{item.origin.systemInfo.folderName}</b>
          </h3>
          <h3>删除后将无法恢复，请谨慎操作。</h3>
        </div>
      ),
    });
    item.operation.deleteGameItem();
    gameList.removeItem(item);
  } catch (error) {}
}

async function handleDeleteGameFiles(item: GameItem) {
  try {
    await usePopupWindowsDialog({
      width: "420px",
      content: (
        <div>
          <h3>
            <span>确认删除游戏文件</span>
            <b class="text-theme">{item.origin.name}</b>
            <span>吗？</span>
          </h3>
          <h3>仅清空 Game 文件夹内的游戏本体，封面与游戏信息将保留。</h3>
          <h3>删除后将无法恢复，请谨慎操作。</h3>
        </div>
      ),
    });
  } catch {
    return; // 用户取消（close 会以 reject 结束）
  }
  try {
    await item.operation.deleteGameFiles();
  } catch (error) {
    // 删除失败必须提示：游戏运行中占用文件时会部分删除失败
    message.error(`删除游戏文件失败：${String(error)}`);
  }
}

async function handleContextMenu(item: GameItem) {
  await usePopupContextMenu({
    options: [
      {
        label: "查看详情",
        key: "view",
        props: {
          onClick: () => handelToDetail(item),
        },
      },
      {
        label: "打开游戏所在位置",
        key: "openFolder",
        props: {
          onClick: () => openPath(item.folderPath || ""),
        },
      },
      // 标记模式的 Game 实际指向源游戏目录，不支持单独删除游戏文件
      ...((item.origin.systemInfo.addMode ?? "copy") === "link"
        ? []
        : [
            {
              label: "删除游戏文件",
              key: "deleteFiles",
              props: {
                onClick: () => handleDeleteGameFiles(item),
              },
            },
          ]),
      {
        label: "删除游戏",
        key: "delete",
        props: {
          onClick: () => handleDeleteGame(item),
        },
      },
    ],
  });
}

const unlistenDragDrop = ref<UnlistenFn>();
async function initListenDragDrop() {
  unlistenDragDrop.value = await listen(
    TauriEvent.DRAG_DROP,
    async ({ payload }: any) => {
      if (!payload?.paths) {
        return;
      }
      const list = await addGames(payload.paths);
      if (Array.isArray(list)) {
        list.forEach(async (item) => {
          const gameItem = await GameItem.create({
            folderPath: item.folderPath,
            initPromise: item.promise,
          });
          gameList.addItem(gameItem);
          await item?.promise;
          await gameItem.reloadOrigin();
        });
      }
    },
  );
}

function handleSearch() {
  if (searchText.value) {
    gameList.setKeyword(searchText.value);
  } else {
    gameList.clearKeyword();
  }
}

function handleKeydown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key === "f") {
    e.preventDefault();
    searchInputRef.value?.focus();
    searchInputRef.value?.select();
  }
}

onActivated(() => {
  initGetGameFolder();
  initListenDragDrop();
  document.addEventListener("keydown", handleKeydown);
});

onDeactivated(() => {
  unlistenDragDrop.value?.();
  document.removeEventListener("keydown", handleKeydown);
});

const sortType = useLocalStorage<GameSortType>(
  "GAME_SORT_TYPE",
  GameSortType.NAME,
);
const sortOptions = [
  { label: "按名称排序", value: GameSortType.NAME },
  { label: "按运行时长", value: GameSortType.RUN_TIME },
  { label: "按最后运行", value: GameSortType.LAST_RUN_TIME },
  { label: "按运行次数", value: GameSortType.RUN_COUNT },
  { label: "按创建时间", value: GameSortType.CREATED_TIME },
];
const gameType = ref<GameTypeKey>();
const gameTypeOptions = [{ label: "全部类型", value: "" }];
GAME_TYPE_MAP.entries().forEach(([key, value]) => {
  gameTypeOptions.push({ label: value, value: key });
});

function handleSortChange(type: GameSortType) {
  gameList.setSortOption({ type });
}

function handleGameTypeChange(type: GameTypeKey | "") {
  if (type === "") {
    gameList.clearCustomFilter("GAME_TYPE");
  } else {
    gameList.setCustomFilter("GAME_TYPE", (item) => item.origin.type === type);
  }
}
</script>

<template>
  <section class="games h-full relative flex flex-col">
    <!-- 背景装饰 -->
    <div class="absolute inset-0 pointer-events-none z-0">
      <div class="stars absolute inset-0"></div>
      <div class="sakura absolute inset-0 overflow-hidden"></div>
    </div>

    <!-- 顶部工具栏 -->
    <header
      class="game-header relative z-[10] flex items-center justify-between gap-4 px-10 py-4"
    >
      <h1 class="flex items-baseline gap-2 m-0 text-lg font-semibold whitespace-nowrap">
        <span class="text-[var(--color-text-primary)]">{{ $t("game.name.title_text") }}</span>
        <span class="text-sm text-[var(--color-text-muted)]">({{ gameList.length }})</span>
      </h1>

      <div class="flex items-center gap-3 flex-1 justify-end">
        <div class="relative w-full max-w-[240px]">
          <input
            ref="searchInputRef"
            v-model="searchText"
            :placeholder="$t('game.input.search')"
            class="w-full h-8 rounded-lg bg-[var(--color-bg-input)] border border-[var(--color-border-purple-3)] px-3 pr-8 text-sm text-[var(--color-text-primary)] outline-none transition-colors placeholder:text-[var(--color-text-muted)] hover:border-[var(--color-border-pink-hover)] focus:border-[var(--color-primary)]"
            @keyup.enter="handleSearch"
          />
          <button
            v-if="searchText"
            class="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--color-secondary)] hover:text-[var(--color-primary)] transition-colors"
            @click="
              searchText = '';
              gameList.clearKeyword();
            "
          >
            <svg
              class="w-4 h-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
            >
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div class="flex items-center gap-2.5">
          <Listbox
            :model-value="gameType ?? ''"
            @update:model-value="(val: string) => { gameType = val as GameTypeKey | undefined; handleGameTypeChange(val as GameTypeKey | ''); }"
          >
          <div class="relative">
            <ListboxButton
              class="relative w-full h-8 rounded-lg bg-[var(--color-bg-input)] border border-[var(--color-border-purple-3)] pl-3 pr-8 text-left text-sm text-[var(--color-text-primary)] cursor-pointer outline-none transition-colors hover:border-[var(--color-border-pink-hover)] focus:border-[var(--color-primary)] min-w-[120px]"
            >
              <span class="block truncate">{{
                gameTypeOptions.find((o) => o.value === (gameType ?? ""))
                  ?.label ?? "游戏类型"
              }}</span>
              <svg
                class="absolute right-2 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-secondary)]"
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
                class="absolute z-10 mt-1 max-h-60 w-full overflow-auto rounded-lg bg-[var(--color-bg-input)] border border-[var(--color-border-purple-4)] py-1 text-sm shadow-xl outline-none"
              >
                <ListboxOption
                  v-for="option in gameTypeOptions"
                  :key="option.value"
                  :value="option.value"
                  v-slot="{ active, selected }"
                >
                  <li
                    :class="[
                      'relative cursor-pointer select-none py-1.5 pl-3 pr-9',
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
                      >{{ option.label }}</span
                    >
                    <span
                      v-if="selected"
                      class="absolute inset-y-0 right-0 flex items-center pr-3 text-[var(--color-primary)]"
                      >✓</span
                    >
                  </li>
                </ListboxOption>
              </ListboxOptions>
            </transition>
          </div>
        </Listbox>
        <Listbox
          :model-value="sortType"
          @update:model-value="(val: string) => { sortType = val as GameSortType; handleSortChange(val as GameSortType); }"
        >
          <div class="relative">
            <ListboxButton
              class="relative w-full h-8 rounded-lg bg-[var(--color-bg-input)] border border-[var(--color-border-purple-3)] pl-3 pr-8 text-left text-sm text-[var(--color-text-primary)] cursor-pointer outline-none transition-colors hover:border-[var(--color-border-pink-hover)] focus:border-[var(--color-primary)] min-w-[120px]"
            >
              <span class="block truncate">{{
                sortOptions.find((o) => o.value === sortType)?.label ??
                "排序方式"
              }}</span>
              <svg
                class="absolute right-2 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-secondary)]"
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
                class="absolute z-10 mt-1 max-h-60 w-full overflow-auto rounded-lg bg-[var(--color-bg-input)] border border-[var(--color-border-purple-4)] py-1 text-sm shadow-xl outline-none"
              >
                <ListboxOption
                  v-for="option in sortOptions"
                  :key="option.value"
                  :value="option.value"
                  v-slot="{ active, selected }"
                >
                  <li
                    :class="[
                      'relative cursor-pointer select-none py-1.5 pl-3 pr-9',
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
                      >{{ option.label }}</span
                    >
                    <span
                      v-if="selected"
                      class="absolute inset-y-0 right-0 flex items-center pr-3 text-[var(--color-primary)]"
                      >✓</span
                    >
                  </li>
                </ListboxOption>
              </ListboxOptions>
            </transition>
          </div>
        </Listbox>
      </div>
        <button
          type="button"
          class="add-btn"
          @click="menuOptions[0]?.click?.()"
        >
          添加游戏
        </button>
      </div>
    </header>

    <!-- 游戏列表 -->
    <div
      v-if="gameFolder"
      ref="listContainerRef"
      class="game-list-container relative z-[1] flex-1 min-h-0 overflow-y-auto p-[0_32px_24px]"
      @scroll="handleScroll"
    >
      <div
        v-if="gameList.length === 0"
        class="flex flex-col items-center justify-center text-center p-[60px_20px]"
      >
        <div class="text-5xl mb-4 opacity-60">📂</div>
        <p class="text-base m-0 mb-1.5 text-[var(--color-text-primary)]">
          还没有游戏呢
        </p>
        <p class="text-[11px] m-0 text-[var(--color-text-muted)]">
          拖拽游戏文件夹到窗口即可添加
        </p>
      </div>
      <template v-else>
        <div
          class="game-grid grid gap-5 grid-cols-[repeat(auto-fill,minmax(180px,1fr))]"
        >
          <div
            v-for="item in displayedItems"
            :key="item.origin.systemInfo.folderName"
          >
            <LoadingContainer :loading="item.initPromise || false">
              <div
                @click="handelToDetail(item as unknown as GameItem)"
                @contextmenu="handleContextMenu(item as unknown as GameItem)"
              >
                <CardItem :gameItem="(item as unknown as GameItem)" />
              </div>
            </LoadingContainer>
          </div>
        </div>
        <div
          v-if="displayedItems.length < gameListRef.length"
          class="load-more flex flex-col items-center gap-1.5 py-6 text-[var(--color-text-muted)]"
        >
          <span>滚动加载更多...</span>
          <span class="loaded-count text-[10px] text-[var(--color-secondary)]"
            >{{ displayedItems.length }} / {{ gameListRef.length }}</span
          >
        </div>
      </template>
    </div>

    <!-- 选择文件夹空状态 -->
    <div
      v-else
      class="empty-state relative z-[1] flex items-center justify-center flex-1"
    >
      <div class="flex flex-col items-center gap-4 text-center">
        <div class="text-5xl opacity-40">📂</div>
        <p class="text-base text-[var(--color-text-muted-2)]">
          {{ $t("game.empty.choose_folder.tooltip") }}
        </p>
        <button
          class="rounded-lg bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-secondary)] px-4 py-1.5 text-sm font-medium text-white transition-all duration-300 hover:shadow-[0_4px_20px_var(--color-shadow-pink-strong)]"
          @click="handleChooseGameFolder"
        >
          {{ $t("game.empty.choose_folder") }}
        </button>
      </div>
    </div>
  </section>
</template>

<style lang="scss" scoped>
.games {
  // flex-col 布局，列表区域自动填充剩余空间
}

// 背景装饰 - 复杂背景图片定位必须保留
.stars {
  position: absolute;
  inset: 0;
  background-image:
    radial-gradient(
      2px 2px at 50px 80px,
      rgba(255, 255, 255, 0.5),
      transparent
    ),
    radial-gradient(
      2px 2px at 200px 150px,
      rgba(255, 255, 255, 0.35),
      transparent
    ),
    radial-gradient(
      1px 1px at 400px 100px,
      rgba(255, 255, 255, 0.3),
      transparent
    ),
    radial-gradient(
      2px 2px at 600px 300px,
      rgba(255, 255, 255, 0.4),
      transparent
    ),
    radial-gradient(
      1px 1px at 800px 200px,
      rgba(255, 255, 255, 0.25),
      transparent
    );
  background-size: 1000px 400px;
}

.sakura {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: radial-gradient(
    ellipse at 50% -10%,
    rgba(255, 143, 163, 0.08) 0%,
    rgba(147, 112, 219, 0.05) 35%,
    transparent 70%
  );
}

// 游戏列表容器 - 滚动条样式保留
.game-list-container {
  &::-webkit-scrollbar {
    width: 6px;
  }

  &::-webkit-scrollbar-track {
    background: rgba(34, 34, 74, 0.4);
  }

  &::-webkit-scrollbar-thumb {
    background: var(--color-border-purple-4);
    border-radius: 3px;

    &:hover {
      background: var(--color-border-pink-hover);
    }
  }
}

// 操作栏按钮 - hover 效果保留
.add-btn {
  display: inline-flex;
  align-items: center;
  height: 32px;
  padding: 0 16px;
  background: linear-gradient(
    135deg,
    var(--color-primary),
    var(--color-secondary)
  );
  border: none;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  color: white;
  cursor: pointer;
  transition: all 0.3s;

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 4px 20px var(--color-shadow-pink-strong);
  }
}

// 游戏卡片 - 四角装饰伪元素
:deep(.card-container) {
  &::before,
  &::after {
    content: "◆";
    position: absolute;
    font-size: 13px;
    color: var(--color-shadow-pink);
    transition: all 0.3s;
    z-index: 2;
  }

  &::before {
    top: 5px;
    left: 8px;
  }

  &::after {
    top: 5px;
    right: 8px;
  }

  &:hover {
    &::before,
    &::after {
      color: var(--color-primary-light);
      text-shadow: 0 0 8px var(--color-shadow-pink-strong);
    }
  }
}

// 边框脉冲动画 - 关键帧动画
:deep(.border-pulse) {
  &::before {
    content: "";
    position: absolute;
    inset: -2px;
    background: linear-gradient(
      45deg,
      var(--color-primary),
      var(--color-secondary),
      var(--color-primary)
    );
    background-size: 200% 200%;
    animation: rainbow-border 3s linear infinite;
    z-index: -1;
  }
}

@keyframes rainbow-border {
  0% {
    background-position: 0% 50%;
  }
  50% {
    background-position: 100% 50%;
  }
  100% {
    background-position: 0% 50%;
  }
}
</style>
