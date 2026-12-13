<script setup lang="ts">
import CheckTag from "@/components/CheckTag/CheckTag.vue";

// ─── 多选：整块标签点一下就开/关 ──────────────────────────────────────────────
const scopeOptions = [
  { key: "map", label: "地图", icon: "◉" },
  { key: "actor", label: "角色", icon: "▲" },
  { key: "item", label: "物品", icon: "■" },
  { key: "skill", label: "技能", icon: "✦" },
  { key: "state", label: "状态", icon: "○" },
  { key: "enemy", label: "敌人", icon: "☠" },
] as const;

const scope = reactive<Record<string, boolean>>({
  map: true,
  actor: false,
  item: true,
  skill: false,
  state: false,
  enemy: false,
});

const scopeCount = computed(() => Object.values(scope).filter(Boolean).length);

// ─── 启动选项：模拟游戏详情页那一排（CE 是独立开关，VNR 是未实现占位） ──────
type LauncherOption = {
  key: string;
  label: string;
  icon: string;
  disabled?: boolean;
  badge?: string;
};

const launcherOptions: LauncherOption[] = [
  { key: "vnr", label: "VNR", icon: "▷", disabled: true, badge: "未实现" },
  { key: "ce", label: "CE", icon: "◈" },
];

const launcher = ref<string>("ce");

function pickLauncher(key: string) {
  // 与详情页一致：点已选中的项 = 关掉（CE 现在是独立开关，不再是互斥组）
  launcher.value = launcher.value === key ? "" : key;
}

// ─── 独立开关（不参与互斥组） ────────────────────────────────────────────────
const jpLocale = ref(true);

// ─── 尺寸 / 禁用 ────────────────────────────────────────────────────────────
const sizes = reactive({ sm: false, md: true, lg: false });

const usage = `<CheckTag v-model="scope.map" label="地图" icon="◉" />

<!-- 独立开关：值存在 store 里时用 :model-value + 事件 -->
<CheckTag
  :model-value="!!game.origin.systemData.ce"
  label="CE"
  @update:model-value="toggleCe"
/>

<!-- 需要小徽标时用 badge -->
<CheckTag :model-value="false" disabled label="VNR" badge="未实现" />`;

// 复用样式
const tailwindStyle = {
  sectionTitle:
    "text-sm font-semibold text-[var(--color-primary-light)] mb-3 flex items-center gap-2",
  previewCard:
    "p-4 rounded-md border border-[var(--color-border-purple-2)] bg-[var(--color-bg-panel)]",
  hint: "text-[11px] text-[var(--text-color-3)] mt-3 leading-relaxed",
} as const;
</script>

<template>
  <div class="space-y-6">
    <!-- 说明 -->
    <div :class="tailwindStyle.previewCard">
      <div class="flex items-start gap-3">
        <span class="text-lg leading-none mt-0.5 text-[var(--color-primary)]">◈</span>
        <div>
          <div class="text-sm font-semibold text-[var(--color-text-primary)] mb-1">
            CheckTag · 整块可选标签
          </div>
          <p :class="tailwindStyle.hint" class="!mt-0">
            样式直接取自游戏详情页的启动器选项（<code class="font-mono">.launcher-chip</code>）：
            胶囊描边 + 极淡白底，选中时换成粉边 + 紫色底 + 浅粉字。
            没有方框、没有勾、没有渐变和动效，选中感完全来自整块配色变化。
            <b class="text-[var(--color-text-primary)]">全站只用这一套</b>，不再有第二种选择样式。
          </p>
        </div>
      </div>
    </div>

    <!-- 多选 -->
    <div>
      <div :class="tailwindStyle.sectionTitle">
        <span class="text-[var(--color-primary)]">◆</span>
        多选
        <span class="ml-1 text-[10px] font-normal text-[var(--text-color-3)]">
          已选 {{ scopeCount }} 项
        </span>
      </div>
      <div :class="tailwindStyle.previewCard">
        <div class="flex flex-wrap gap-3">
          <CheckTag
            v-for="o in scopeOptions"
            :key="o.key"
            v-model="scope[o.key]"
            :label="o.label"
            :icon="o.icon"
          />
        </div>
        <p :class="tailwindStyle.hint">
          点击范围就是整块，不需要对齐、不需要算标签宽度。
        </p>
      </div>
    </div>

    <!-- 互斥单选 -->
    <div>
      <div :class="tailwindStyle.sectionTitle">
        <span class="text-[var(--color-primary)]">◆</span>
        启动选项（详情页那一排）
      </div>
      <div :class="tailwindStyle.previewCard">
        <div class="flex gap-3">
          <CheckTag
            v-for="o in launcherOptions"
            :key="o.key"
            :model-value="launcher === o.key"
            :disabled="o.disabled"
            :label="o.label"
            :badge="o.badge"
            :icon="o.icon"
            @update:model-value="pickLauncher(o.key)"
          />
        </div>
        <p :class="tailwindStyle.hint">
          当前值：<code class="font-mono text-[var(--color-primary-light)]">{{ launcher || '(无)' }}</code>
          —— CE 是独立开关；VNR 是未实现占位。编辑器注入已改为启动时自动发生，不再占一个开关位。
        </p>
      </div>
    </div>

    <!-- 独立开关 -->
    <div>
      <div :class="tailwindStyle.sectionTitle">
        <span class="text-[var(--color-primary)]">◆</span>
        独立开关（不参与互斥组）
      </div>
      <div :class="tailwindStyle.previewCard">
        <div class="flex gap-3">
          <CheckTag
            v-model="jpLocale"
            label="日语环境"
            title="以日语区域启动（LocaleEmulator）"
          />
        </div>
        <p :class="tailwindStyle.hint">
          和互斥组是同一组件，只是值各自独立，写法回到最普通的 <code class="font-mono">v-model</code>。
        </p>
      </div>
    </div>

    <!-- 尺寸 / 禁用 -->
    <div>
      <div :class="tailwindStyle.sectionTitle">
        <span class="text-[var(--color-primary)]">◆</span>
        尺寸与禁用
      </div>
      <div :class="tailwindStyle.previewCard">
        <div class="flex flex-wrap items-center gap-3">
          <CheckTag v-model="sizes.sm" label="sm" size="sm" />
          <CheckTag v-model="sizes.md" label="md（默认）" size="md" />
          <CheckTag v-model="sizes.lg" label="lg" size="lg" />
        </div>
        <div class="flex flex-wrap items-center gap-3 mt-4">
          <CheckTag :model-value="true" label="已选 · 禁用" disabled />
          <CheckTag :model-value="false" label="未选 · 禁用" disabled />
        </div>
        <p :class="tailwindStyle.hint">
          sm 用于工具条（高约 24px，和 28px 按钮同排），md 是详情页用的默认值。
        </p>
      </div>
    </div>

    <!-- 用法 -->
    <div>
      <div :class="tailwindStyle.sectionTitle">
        <span class="text-[var(--color-primary)]">◆</span>
        用法
      </div>
      <div :class="tailwindStyle.previewCard">
        <pre class="text-[11px] leading-relaxed text-[var(--color-text-1)] font-mono overflow-x-auto m-0">{{ usage }}</pre>
      </div>
    </div>
  </div>
</template>
