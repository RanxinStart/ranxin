<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import systemConfig from "@/utils/class/SystemConfig/SystemConfig";
import CheckTag from "@/components/CheckTag/CheckTag.vue";
import {
  usePrivacyMode,
  initPrivacyMode,
  setPrivacyMode,
} from "@/utils/privacy";

const { privacyMode } = usePrivacyMode();
import { Listbox, ListboxButton, ListboxOptions, ListboxOption } from "@headlessui/vue";

const { t, locale } = useI18n();
const router = useRouter();

const isDev = import.meta.env.DEV;
function gotoTestSandbox() {
  router.push("/test");
}

// ─── tailwindStyle ───────────────────────────────────────────────────────────
// 只提取出现 3 次或以上的复用样式
const tailwindStyle = {
  // 区域标题 — 出现 3 次
  sectionHeader: 'flex items-center gap-2 mb-4',
  // 设置项 — 出现 3 次
  settingItem: 'flex items-center justify-between py-4 border-b border-[var(--color-border-purple)] last:border-b-0 last:pb-0 first:pt-0',
  // 设置标签 — 出现 3 次
  settingLabel: 'flex items-center gap-2.5 min-w-[140px]',
  // 设置控制区 — 出现 3 次
  settingControl: 'flex items-center gap-3 flex-1 justify-end',
} as const;

// ─── 配置数据 ────────────────────────────────────────────────────────────────
const gameFolder = ref("");
const ceProgram = ref("");
const addGameMode = ref<"copy" | "link">("copy");

// 语言选项
const languageOptions = [
  { label: "中文", value: "zh-CN" },
  { label: "English", value: "en-US" },
];

// 添加游戏方式选项
const addGameModeOptions = computed(() => [
  { label: t("settings.path.add_game_mode.copy"), value: "copy" },
  { label: t("settings.path.add_game_mode.link"), value: "link" },
]);

// 当前模式说明
const addGameModeDesc = computed(() => {
  return addGameMode.value === "link"
    ? t("settings.path.add_game_mode.link_desc")
    : t("settings.path.add_game_mode.copy_desc");
});

const currentLanguage = computed({
  get: () => locale.value,
  set: (val: string) => {
    locale.value = val;
    localStorage.setItem("locale", val);
  },
});

const currentAddGameMode = computed({
  get: () => addGameMode.value,
  set: (val: "copy" | "link") => {
    addGameMode.value = val;
    // fire-and-forget 异步持久化
    systemConfig.setConfig("addGameMode", val).catch((e) =>
      console.error("保存添加游戏方式失败:", e),
    );
  },
});

// 隐私模式：切换即持久化，失败时回滚
async function onPrivacyToggle(value: boolean) {
  const ok = await setPrivacyMode(value);
  if (!ok) {
    // 回滚显示的开关状态（setPrivacyMode 内部已回滚共享状态）
    privacyMode.value = !value;
  }
}

// 加载配置
async function loadConfig() {
  try {
    gameFolder.value = await systemConfig.getConfig("gameFolder") || "";
    ceProgram.value = await systemConfig.getConfig("ceProgram") || "";
    addGameMode.value = (await systemConfig.getConfig("addGameMode")) || "copy";
    await initPrivacyMode();
  } catch (error) {
    console.error("加载配置失败:", error);
  }
}

// 选择游戏文件夹
async function handleChooseGameFolder() {
  const success = await systemConfig.chooseGameFolder();
  if (success) {
    gameFolder.value = await systemConfig.getConfig("gameFolder") || "";
  }
}

// 选择 Cheat Engine 可执行文件
async function handleChooseCeProgram() {
  try {
    const file = await systemConfig.chooseFile({
      title: "选择 Cheat Engine 程序",
      configKey: "ceProgram",
    });
    ceProgram.value = file;
  } catch (error) {
    console.log("取消选择或选择失败");
  }
}

onMounted(() => {
  loadConfig();
});
</script>

<template>
  <section class="h-full relative flex flex-col">
    <!-- 背景装饰 -->
    <div class="absolute inset-0 pointer-events-none z-0">
      <div class="bg-stars"></div>
      <div class="bg-sakura"></div>
      <div class="bg-vignette"></div>
    </div>

    <!-- 顶部标题栏 -->
    <header class="relative z-[1] flex items-center justify-center p-[20px_40px_12px] gap-6">
      <div class="flex-1 h-[2px] max-w-[150px] bg-gradient-to-r from-transparent to-[var(--color-primary)]"></div>
      <div class="text-center">
        <h1 class="flex items-center justify-center gap-2.5 m-0 text-2xl font-bold">
          <span class="text-[28px]">⚙️</span>
          <span class="title-gradient">{{ t("settings.title") }}</span>
        </h1>
        <p class="mt-1 text-[11px] tracking-[4px] text-[var(--color-text-muted)]">— 个性化你的世界 —</p>
      </div>
      <div class="flex-1 h-[2px] max-w-[150px] bg-gradient-to-r from-[var(--color-secondary)] to-transparent"></div>
    </header>

    <!-- 设置内容 -->
    <div class="settings-scroll relative z-[1] flex-1 overflow-y-auto p-[0_40px_24px]">
      <!-- 路径设置 -->
      <div class="mb-8">
        <div :class="tailwindStyle.sectionHeader">
          <span class="text-[14px] text-[var(--color-primary)]">◆</span>
          <h2 class="text-lg font-semibold text-[var(--color-primary-light)] m-0">{{ t("settings.path.title") }}</h2>
          <span class="text-[14px] text-[var(--color-primary)]">◆</span>
        </div>

        <div class="settings-card">
          <!-- 游戏文件夹 -->
          <div :class="tailwindStyle.settingItem">
            <div :class="tailwindStyle.settingLabel">
              <span class="text-xl">🎮</span>
              <span class="text-sm text-[var(--text-color)] font-medium">{{ t("settings.path.game_folder") }}</span>
            </div>
            <div :class="tailwindStyle.settingControl">
              <div class="flex-1 max-w-[400px] px-3 py-2 bg-[var(--color-bg-input-dark)] border border-[var(--color-border-purple-2)] rounded-md overflow-hidden">
                <span v-if="gameFolder" class="block text-xs text-[var(--text-color-1)] whitespace-nowrap overflow-hidden text-ellipsis">{{ gameFolder }}</span>
                <span v-else class="text-xs text-[var(--color-text-3)] italic">{{ t("settings.path.not_set") }}</span>
              </div>
              <button
                class="choose-btn"
                @click="handleChooseGameFolder"
              >
                {{ t("settings.path.choose") }}
              </button>
            </div>
          </div>

          <!-- Cheat Engine 程序 -->
          <div :class="tailwindStyle.settingItem">
            <div :class="tailwindStyle.settingLabel">
              <span class="text-xl">⚡</span>
              <span class="text-sm text-[var(--text-color)] font-medium">{{ t("settings.path.ce_program") }}</span>
            </div>
            <div :class="tailwindStyle.settingControl">
              <div class="flex-1 max-w-[400px] px-3 py-2 bg-[var(--color-bg-input-dark)] border border-[var(--color-border-purple-2)] rounded-md overflow-hidden">
                <span v-if="ceProgram" class="block text-xs text-[var(--text-color-1)] whitespace-nowrap overflow-hidden text-ellipsis">{{ ceProgram }}</span>
                <span v-else class="text-xs text-[var(--color-text-3)] italic">{{ t("settings.path.not_set") }}</span>
              </div>
              <button
                class="choose-btn"
                @click="handleChooseCeProgram"
              >
                {{ t("settings.path.choose") }}
              </button>
            </div>
          </div>

          <!-- 添加游戏方式 -->
          <div :class="tailwindStyle.settingItem">
            <div :class="tailwindStyle.settingLabel">
              <span class="text-xl">📥</span>
              <span class="text-sm text-[var(--text-color)] font-medium">{{ t("settings.path.add_game_mode") }}</span>
            </div>
            <div :class="tailwindStyle.settingControl">
              <div class="flex flex-col items-end gap-1 flex-1 max-w-[400px]">
                <Listbox v-model="currentAddGameMode">
                  <div class="relative min-w-[140px]">
                    <ListboxButton class="language-select">
                      <span>{{ addGameModeOptions.find(o => o.value === currentAddGameMode)?.label }}</span>
                      <svg class="w-4 h-4 text-[var(--color-secondary)]" viewBox="0 0 20 20" fill="currentColor">
                        <path fill-rule="evenodd" d="M10 3a.75.75 0 01.55.24l3.25 3.5a.75.75 0 11-1.1 1.02L10 4.852 7.3 7.76a.75.75 0 01-1.1-1.02l3.25-3.5A.75.75 0 0110 3z" />
                      </svg>
                    </ListboxButton>
                    <transition leave-active-class="transition duration-100 ease-in" leave-from-class="opacity-100" leave-to-class="opacity-0">
                      <ListboxOptions class="language-options">
                        <ListboxOption
                          v-for="option in addGameModeOptions"
                          :key="option.value"
                          :value="option.value"
                          v-slot="{ active, selected }"
                        >
                          <li :class="['relative cursor-pointer select-none py-2 pl-3 pr-9 rounded text-sm transition-colors', active ? 'bg-[var(--color-bg-pink-active)] text-[var(--color-primary-light)]' : 'text-[var(--text-color)]']">
                            <span :class="['block truncate', selected && 'font-semibold']">{{ option.label }}</span>
                            <span v-if="selected" class="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--color-primary)]">✓</span>
                          </li>
                        </ListboxOption>
                      </ListboxOptions>
                    </transition>
                  </div>
                </Listbox>
                <span class="text-[11px] text-[var(--color-text-3)] text-right leading-snug">{{ addGameModeDesc }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 界面设置 -->
      <div class="mb-8">
        <div :class="tailwindStyle.sectionHeader">
          <span class="text-[14px] text-[var(--color-secondary)]">◆</span>
          <h2 class="text-lg font-semibold text-[var(--color-secondary-light)] m-0">{{ t("settings.interface.title") }}</h2>
          <span class="text-[14px] text-[var(--color-secondary)]">◆</span>
        </div>

        <div class="settings-card">
          <!-- 语言选择 -->
          <div :class="tailwindStyle.settingItem">
            <div :class="tailwindStyle.settingLabel">
              <span class="text-xl">🌐</span>
              <span class="text-sm text-[var(--text-color)] font-medium">{{ t("settings.interface.language") }}</span>
            </div>
            <div :class="tailwindStyle.settingControl">
              <Listbox v-model="currentLanguage">
                <div class="relative min-w-[140px]">
                  <ListboxButton class="language-select">
                    <span>{{ languageOptions.find(o => o.value === currentLanguage)?.label }}</span>
                    <svg class="w-4 h-4 text-[var(--color-secondary)]" viewBox="0 0 20 20" fill="currentColor">
                      <path fill-rule="evenodd" d="M10 3a.75.75 0 01.55.24l3.25 3.5a.75.75 0 11-1.1 1.02L10 4.852 7.3 7.76a.75.75 0 01-1.1-1.02l3.25-3.5A.75.75 0 0110 3z" />
                    </svg>
                  </ListboxButton>
                  <transition leave-active-class="transition duration-100 ease-in" leave-from-class="opacity-100" leave-to-class="opacity-0">
                    <ListboxOptions class="language-options">
                      <ListboxOption
                        v-for="option in languageOptions"
                        :key="option.value"
                        :value="option.value"
                        v-slot="{ active, selected }"
                      >
                        <li :class="['relative cursor-pointer select-none py-2 pl-3 pr-9 rounded text-sm transition-colors', active ? 'bg-[var(--color-bg-pink-active)] text-[var(--color-primary-light)]' : 'text-[var(--text-color)]']">
                          <span :class="['block truncate', selected && 'font-semibold']">{{ option.label }}</span>
                          <span v-if="selected" class="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--color-primary)]">✓</span>
                        </li>
                      </ListboxOption>
                    </ListboxOptions>
                  </transition>
                </div>
              </Listbox>
            </div>
          </div>

          <!-- 隐私模式 -->
          <div :class="tailwindStyle.settingItem">
            <div :class="tailwindStyle.settingLabel">
              <span class="text-xl">🔒</span>
              <span class="text-sm text-[var(--text-color)] font-medium">{{ t("settings.interface.privacy_mode") }}</span>
            </div>
            <div :class="tailwindStyle.settingControl">
              <div class="flex flex-col items-end gap-1 flex-1 max-w-[400px]">
                <CheckTag
                  :model-value="privacyMode"
                  :label="privacyMode ? t('settings.interface.privacy_mode_state') : t('settings.interface.privacy_mode_off')"
                  size="sm"
                  @update:model-value="onPrivacyToggle"
                />
                <span class="text-[11px] text-[var(--color-text-3)] text-right leading-snug">{{ t("settings.interface.privacy_mode_desc") }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 关于 -->
      <div class="mb-8">
        <div :class="tailwindStyle.sectionHeader">
          <span class="text-[14px] text-[var(--color-primary)]">◆</span>
          <h2 class="text-lg font-semibold text-[var(--color-primary-light)] m-0">{{ t("settings.about.title") }}</h2>
          <span class="text-[14px] text-[var(--color-primary)]">◆</span>
        </div>

        <div class="settings-card text-center py-7 px-5">
          <div class="flex items-center justify-center gap-3 mb-2">
            <span class="logo-icon text-[36px]">🌸</span>
            <span class="logo-text text-2xl font-bold tracking-wider">YouGuan</span>
          </div>
          <div class="text-xs text-[var(--text-color-2)] mb-3">v0.1.0</div>
          <div class="text-sm text-[var(--text-color-1)] mb-4 leading-relaxed">{{ t("settings.about.description") }}</div>
          <div class="flex justify-center gap-2">
            <span class="tech-tag">Tauri</span>
            <span class="tech-tag">Vue 3</span>
            <span class="tech-tag">TypeScript</span>
          </div>
        </div>
      </div>

      <!-- 开发沙盒入口（仅 dev 模式可见） -->
      <div v-if="isDev" class="mb-8">
        <div :class="tailwindStyle.sectionHeader">
          <span class="text-[14px] text-[var(--color-secondary)]">◆</span>
          <h2 class="text-lg font-semibold text-[var(--color-secondary-light)] m-0">开发沙盒</h2>
          <span class="text-[14px] text-[var(--color-secondary)]">◆</span>
        </div>
        <div class="settings-card flex items-center justify-between gap-4">
          <div class="flex flex-col gap-1">
            <div class="flex items-center gap-2">
              <span class="text-sm font-medium text-[var(--text-color)]">🧪 测试路由 /test</span>
              <span class="dev-badge">DEV ONLY</span>
            </div>
            <span class="text-xs text-[var(--color-text-3)]">弹窗测试 / 组件预览 / API 调试 / 样式预览</span>
          </div>
          <button class="choose-btn" @click="gotoTestSandbox">进入沙盒</button>
        </div>
      </div>
    </div>
  </section>
</template>

<style lang="scss" scoped>
/* 背景装饰 — 多层 gradient 叠加，必须用 CSS */
.bg-stars {
  position: absolute;
  inset: 0;
  background-image:
    radial-gradient(2px 2px at 50px 80px, rgba(255,255,255,0.8), transparent),
    radial-gradient(2px 2px at 200px 150px, rgba(255,255,255,0.6), transparent),
    radial-gradient(1px 1px at 400px 100px, rgba(255,255,255,0.5), transparent),
    radial-gradient(2px 2px at 600px 300px, rgba(255,255,255,0.7), transparent),
    radial-gradient(1px 1px at 800px 200px, rgba(255,255,255,0.4), transparent);
  background-size: 1000px 400px;
}

.bg-sakura {
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse at 20% 0%, rgba(255, 182, 193, 0.15) 0%, transparent 50%),
              radial-gradient(ellipse at 80% 100%, rgba(147, 112, 219, 0.1) 0%, transparent 50%);
}

.bg-vignette {
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse at center, transparent 30%, rgba(13, 13, 30, 0.6) 100%);
}

/* 设置卡片 — 复合 hover 动效（transform + shadow 联动） */
.settings-card {
  background: linear-gradient(135deg, var(--color-bg-panel), var(--color-bg-dark));
  border: 1px solid var(--color-border-purple-2);
  border-radius: 12px;
  padding: 20px;
  backdrop-filter: blur(10px);
  transition: all 0.3s ease;

  &:hover {
    border-color: var(--color-border-pink);
    box-shadow: 0 4px 20px rgba(13, 13, 30, 0.3), 0 0 15px rgba(255, 143, 163, 0.05);
  }
}

/* 选择按钮 — 复合 hover 动效 */
.choose-btn {
  padding: 8px 16px;
  background: linear-gradient(135deg, var(--color-bg-pink-active), var(--color-bg-purple));
  border: 1px solid var(--color-border-pink);
  border-radius: 6px;
  color: var(--color-primary-light);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.3s ease;
  white-space: nowrap;

  &:hover {
    background: linear-gradient(135deg, rgba(255, 143, 163, 0.3), rgba(147, 112, 219, 0.3));
    border-color: var(--color-border-pink-hover);
    transform: translateY(-1px);
    box-shadow: 0 4px 12px var(--color-shadow-pink);
  }

  &:active {
    transform: translateY(0);
  }
}

/* 语言选择 — 复合 hover 动效 */
.language-select {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  background: var(--color-bg-input-dark);
  border: 1px solid var(--color-border-purple-3);
  border-radius: 6px;
  color: var(--text-color);
  font-size: 13px;
  cursor: pointer;
  transition: all 0.2s ease;
  outline: none;

  &:hover {
    border-color: var(--color-border-pink-hover);
  }
}

/* 语言选项列表 */
.language-options {
  position: absolute;
  z-index: 10;
  margin-top: 4px;
  width: 100%;
  max-height: 200px;
  overflow: auto;
  background: var(--color-bg-input);
  border: 1px solid var(--color-border-purple-4);
  border-radius: 8px;
  padding: 4px;
  outline: none;
  box-shadow: 0 8px 24px rgba(13, 13, 30, 0.4);
}

/* logo 渐变文字 — background-clip 必须用 CSS */
.logo-text {
  background: linear-gradient(135deg, var(--color-primary), var(--color-secondary));
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}

/* logo 动画 — @keyframes 必须用 CSS */
.logo-icon {
  animation: bounce 2s ease-in-out infinite;
  filter: drop-shadow(0 0 10px rgba(255, 107, 157, 0.5));
}

@keyframes bounce {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-5px); }
}

/* 标题渐变文字 */
.title-gradient {
  background: linear-gradient(135deg, var(--color-primary-light), var(--color-secondary-light));
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}

/* 技术标签 */
.tech-tag {
  padding: 4px 12px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 12px;
  font-size: 11px;
  color: var(--text-color-2);
}

/* DEV 标识 */
.dev-badge {
  padding: 2px 6px;
  background: var(--color-bg-pink-active);
  border: 1px solid var(--color-border-pink);
  border-radius: 4px;
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.5px;
  color: var(--color-primary-light);
}

/* 滚动条样式 — 必须用 CSS */
.settings-scroll {
  &::-webkit-scrollbar {
    width: 6px;
  }

  &::-webkit-scrollbar-track {
    background: rgba(34, 34, 74, 0.35);
  }

  &::-webkit-scrollbar-thumb {
    background: var(--color-border-purple-4);
    border-radius: 3px;

    &:hover {
      background: var(--color-border-pink-hover);
    }
  }
}
</style>
