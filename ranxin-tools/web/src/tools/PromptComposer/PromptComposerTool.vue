<script setup lang="ts">
import { ref } from "vue";
import { useRouter } from "vue-router";
import RoleComposerTab from "./components/RoleComposerTab.vue";
import SceneComposerTab from "./components/SceneComposerTab.vue";

type TabKey = "role" | "scene";

const router = useRouter();
const tab = ref<TabKey>("role");
const tabs: readonly { key: TabKey; label: string }[] = [
  { key: "role", label: "角色部位替换" },
  { key: "scene", label: "分场景构建" },
];
</script>

<template>
  <div class="relative h-full w-full overflow-hidden">
    <nav
      class="absolute left-4 top-4 z-50 flex items-center gap-1 rounded-card border border-gold-line/60 bg-paper-soft/95 p-1 shadow-glass backdrop-blur"
    >
      <button
        type="button"
        class="rounded-button px-3 py-1.5 text-xs text-ink-dim hover:bg-paper-deep hover:text-ink"
        title="返回工具大厅"
        @click="router.push('/')"
      >
        ← 返回
      </button>
      <span class="mx-1 h-4 w-px bg-gold-line/60" />
      <button
        v-for="item in tabs"
        :key="item.key"
        type="button"
        class="rounded-button px-3 py-1.5 text-xs transition-colors"
        :class="
          tab === item.key
            ? 'bg-ink text-paper-soft'
            : 'text-ink-dim hover:bg-paper-deep hover:text-ink'
        "
        :aria-pressed="tab === item.key"
        @click="tab = item.key"
      >
        {{ item.label }}
      </button>
    </nav>

    <div class="h-full overflow-hidden pt-16">
      <RoleComposerTab v-if="tab === 'role'" class="h-full" />
      <SceneComposerTab v-else class="h-full" />
    </div>
  </div>
</template>
