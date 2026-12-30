<script setup lang="ts">
import { type Component, computed, defineAsyncComponent, ref, toRefs } from "vue";
import { RouterLink, useRoute } from "vue-router";
import RuleDesign from "@/components/rules/RuleDesign.vue";
import RuleExploration from "@/components/rules/RuleExploration.vue";
import RuleRelations from "@/components/rules/RuleRelations.vue";
import RuleSection from "@/components/rules/RuleSection.vue";
import type { RuleCatalog, RuleDocumentDetail } from "@/types/rules";

const designComponents: Record<string, Component> = {
  "research-report": defineAsyncComponent(() => import("./RuleDesignReport.vue")),
  galgame: defineAsyncComponent(() => import("./RuleDesignGalgame.vue")),
  "grid-layout": defineAsyncComponent(() => import("./RuleDesignGrid.vue")),
  workbench: defineAsyncComponent(() => import("./RuleDesignMinimal.vue")),
  minimal: defineAsyncComponent(() => import("./RuleDesignMinimal.vue")),
  cyberpunk: defineAsyncComponent(() => import("./RuleDesignCyberpunk.vue")),
  hacker: defineAsyncComponent(() => import("./RuleDesignHacker.vue")),
  qzone: defineAsyncComponent(() => import("./RuleDesignQzone.vue")),
  "anime-jirai-comic": defineAsyncComponent(() => import("./RuleDesignJirai.vue")),
  "anime-choten-y2k": defineAsyncComponent(() => import("./RuleDesignY2k.vue")),
  "anime-qmo-game-ui": defineAsyncComponent(() => import("./RuleDesignQmo.vue")),
};

const props = defineProps<{
  detail: RuleDocumentDetail;
  catalog: RuleCatalog;
}>();
const { detail, catalog } = toRefs(props);
const route = useRoute();
const article = ref<HTMLElement>();
const designComponent = computed(() => {
  const layout = props.detail.visual.design?.layout ?? "galgame";
  return designComponents[layout] ?? RuleDesign;
});

function scrollToHash(): void {
  let id = route.hash.slice(1);
  try {
    id = decodeURIComponent(id);
  } catch {
    return;
  }
  if (id) {
    requestAnimationFrame(() =>
      article.value
        ?.querySelector(`#${CSS.escape(id)}`)
        ?.scrollIntoView({ block: "start", behavior: "instant" }),
    );
  }
}
</script>

<template>
  <article
    ref="article"
    class="mx-auto space-y-5 p-3 @min-[650px]:p-5"
    :class="detail.visual.design?.layout === 'grid-layout' ? 'max-w-[104rem]' : 'max-w-6xl'"
  >
    <header class="max-w-4xl">
      <div class="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
        <RouterLink to="/rules" class="hover:text-accent">规则目录</RouterLink>
        <span aria-hidden="true">/</span>
        <span>{{ detail.document.category }}</span>
        <span class="rounded bg-accent-soft px-2 py-0.5 font-mono text-accent">
          v{{ detail.document.version }}
        </span>
        <span>{{ detail.document.status }}</span>
      </div>
      <h1 class="mt-2 text-lg leading-tight font-semibold @min-[650px]:text-xl">
        {{ detail.document.title }}
      </h1>
      <p class="mt-2 text-sm leading-6 text-ink-soft">{{ detail.visual.intro }}</p>
      <p class="mt-3 break-all font-mono text-[10px] text-ink-soft">{{ detail.document.source }}</p>
      <button
        v-if="detail.visual.kind !== 'exploration'"
        type="button"
        class="mt-2 mr-3 text-xs text-accent hover:underline"
        @click="article?.querySelector('#rule-links')?.scrollIntoView({ block: 'start' })"
      >
        查看规则关系图 ↓
      </button>
      <RouterLink
        v-if="detail.document.source.endsWith('/AGENTS.md')"
        class="text-xs text-accent"
        :to="{
          path: '/map',
          query: { project: detail.document.source.slice(0, -'/AGENTS.md'.length) },
        }"
        >查看项目地图 ↗</RouterLink
      >
      <RouterLink
        v-else-if="detail.document.id === 'architecture'"
        class="text-xs text-accent"
        to="/map"
        >查看全局拓扑 ↗</RouterLink
      >
      <aside
        v-if="detail.visual.warning"
        class="mt-4 border-l-2 border-ochre bg-surface px-4 py-3 text-sm text-ink-soft"
      >
        {{ detail.visual.warning }}
      </aside>
    </header>

    <Suspense @resolve="scrollToHash">
      <component
        v-if="detail.visual.kind === 'design' && detail.visual.design"
        :is="designComponent"
        :design="detail.visual.design"
      />
    </Suspense>

    <RuleExploration
      v-if="detail.visual.kind === 'exploration' && detail.visual.exploration"
      :exploration="detail.visual.exploration"
      :documents="catalog.documents"
    />

    <section v-if="detail.visual.sections.length" class="space-y-9">
      <RuleSection v-for="section in detail.visual.sections" :key="section.id" :section="section" />
    </section>

    <RuleRelations
      v-if="detail.visual.kind !== 'exploration'"
      id="rule-links"
      class="border-t border-line pt-5"
      :center="{ id: detail.document.id, title: detail.document.title }"
      :related="
        detail.document.topics.map((id) => ({
          id,
          title: id,
          href: `/rules/rule-exploration#explore-${id}`,
        }))
      "
      center-label="当前规则"
      related-label="探索主题"
    />

    <details id="source" class="scroll-mt-5 border-t border-line pt-4">
      <summary class="cursor-pointer text-sm font-medium">查看 Markdown 原文</summary>
      <pre
        class="mt-4 overflow-x-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-surface p-4 font-mono text-xs leading-6"
      >{{ detail.sourceText }}</pre>
    </details>
  </article>
</template>
