<script setup lang="ts">
import { Copy } from "@lucide/vue";
import { computed, ref } from "vue";
import RuleRelations from "@/components/rules/RuleRelations.vue";
import { copyText } from "@/lib/copyText";
import type { RuleDocumentSummary, RuleExploration } from "@/types/rules";

const props = defineProps<{
  exploration: RuleExploration;
  documents: RuleDocumentSummary[];
}>();

const filter = ref("");
const copyStatus = ref("");
const expandedTopic = ref<string>();
const filteredTopics = computed(() => {
  const query = filter.value.trim().toLocaleLowerCase();
  return props.exploration.topics.filter((topic) => {
    const group = props.exploration.groups.find((entry) => entry.id === topic.group);
    return (
      !query ||
      [topic.title, topic.intro, topic.research, group?.title, ...topic.angles, ...topic.questions]
        .join(" ")
        .toLocaleLowerCase()
        .includes(query)
    );
  });
});

function relatedDocuments(topicId: string): RuleDocumentSummary[] {
  return props.documents.filter((document) => document.topics.includes(topicId));
}

async function copyPrompt(topic: RuleExploration["topics"][number]): Promise<void> {
  const group = props.exploration.groups.find((entry) => entry.id === topic.group);
  const related = relatedDocuments(topic.id);
  const prompt = [
    `调研方向：${topic.title}`,
    group ? `所属领域：${group.title} — ${group.description}` : "",
    topic.intro,
    "可讨论角度：",
    ...topic.angles.map((item) => `- ${item}`),
    "需要回答的问题：",
    ...topic.questions.map((item) => `- ${item}`),
    `资料重点：${topic.research}`,
    "相关规则：",
    ...(related.length
      ? related.map((document) => `- ${document.source}（v${document.version}）`)
      : ["- 请先检索项目现有约定"]),
    `实际调研日期：${new Date().toLocaleDateString("sv-SE")}`,
    "先比较现状与候选，再等待我选定；不要自行修改规则。",
  ]
    .filter(Boolean)
    .join("\n");
  try {
    if (!(await copyText(prompt))) throw new Error("复制失败");
    copyStatus.value = `已复制：${topic.title}`;
  } catch {
    copyStatus.value = "复制失败，请检查本机浏览器的剪贴板权限。";
  }
}
</script>

<template>
  <section class="space-y-5">
    <header class="panel p-5 sm:p-7">
      <p class="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">
        {{ exploration.groups.length }} 个领域 · {{ exploration.topics.length }} 个讨论入口
      </p>
      <h2 class="mt-2 text-2xl font-bold tracking-tight">下一条规则，从哪里开始？</h2>
      <p class="mt-2 max-w-3xl text-sm leading-7 text-ink-soft">
        浏览已有约定与可探索方向，复制提示词后再调研、讨论和决定。候选方向不会自动生效。
      </p>
    </header>
    <label class="block">
      <span class="sr-only">搜索探索方向</span>
      <input
        v-model="filter"
        type="search"
        class="field"
        placeholder="搜索探索方向、问题或资料重点"
      >
    </label>
    <div class="grid gap-3 lg:grid-cols-2">
      <article
        v-for="topic in filteredTopics"
        :key="topic.id"
        :id="`explore-${topic.id}`"
        class="panel scroll-mt-5 p-4 sm:p-5"
      >
        <p class="font-mono text-[10px] uppercase tracking-widest text-ink-soft">
          {{ exploration.groups.find((group) => group.id === topic.group)?.title }}
        </p>
        <h3 class="mt-2 text-lg font-semibold">{{ topic.title }}</h3>
        <p class="mt-2 text-sm leading-6 text-ink-soft">{{ topic.intro }}</p>
        <div class="mt-3 flex flex-wrap gap-1.5">
          <span
            v-for="angle in topic.angles"
            :key="angle"
            class="rounded-full bg-paper-deep px-2.5 py-1 text-[11px] text-ink-soft"
          >
            {{ angle }}
          </span>
        </div>
        <details class="mt-4 border-t border-line pt-3">
          <summary class="cursor-pointer text-xs font-medium text-accent">
            讨论问题与资料重点
          </summary>
          <ul class="mt-3 list-disc space-y-1 pl-5 text-xs leading-5 text-ink-soft">
            <li v-for="question in topic.questions" :key="question">{{ question }}</li>
          </ul>
          <p class="mt-3 text-xs leading-5 text-ink-soft">{{ topic.research }}</p>
        </details>
        <div class="mt-4 flex flex-wrap items-center justify-between gap-2">
          <button type="button" class="btn-quiet" @click="copyPrompt(topic)">
            <Copy :size="14" aria-hidden="true" />
            复制调研提示词
          </button>
          <button
            type="button"
            class="btn-quiet"
            :aria-expanded="expandedTopic === topic.id"
            @click="expandedTopic = expandedTopic === topic.id ? undefined : topic.id"
          >
            {{
              expandedTopic === topic.id
                ? "收起关系图"
                : "查看关系图 · " + relatedDocuments(topic.id).length
            }}
          </button>
        </div>
        <RuleRelations
          v-if="expandedTopic === topic.id"
          class="mt-3 border-t border-line pt-3"
          :center="{ id: topic.id, title: topic.title }"
          :related="
            relatedDocuments(topic.id).map((document) => ({
              id: document.id,
              title: document.title,
              href: `/rules/${document.id}`,
            }))
          "
          center-label="探索主题"
          related-label="关联规则"
        />
      </article>
    </div>
    <p v-if="copyStatus" role="status" aria-live="polite" class="text-xs text-ink-soft">
      {{ copyStatus }}
    </p>
  </section>
</template>
