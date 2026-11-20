<script setup lang="ts">
import { Download, Search } from "@lucide/vue";
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import * as api from "@/api";
import SkillTagList from "@/components/SkillTagList.vue";
import SkillTagPicker from "@/components/SkillTagPicker.vue";
import UploadSkill from "@/components/UploadSkill.vue";
import ConfirmSkillAction from "@/popup/skill/ConfirmSkillAction.vue";
import type { ReleaseDto, RevisionDto, TagDto, UserDto } from "@/types/skill";

const props = defineProps<{ user: UserDto }>();
const emit = defineEmits<{ sessionExpired: [] }>();
const editor = computed(() => props.user.role !== "viewer");
const publisher = computed(() => props.user.role === "super_admin");
const tab = ref<"catalog" | "drafts">("catalog");
const query = ref("");
const tags = ref<string[]>([]);
const tagOptions = ref<TagDto[]>([]);
const releases = ref<ReleaseDto[]>([]);
const drafts = ref<RevisionDto[]>([]);
const versions = ref<ReleaseDto[]>([]);
const selected = ref("");
const busy = ref(false);
const error = ref("");
const notice = ref("");
const lifetime = new AbortController();
onBeforeUnmount(() => lifetime.abort());

async function run(action: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  notice.value = "";
  try {
    await action();
  } catch (reason) {
    if (api.unauthorized(reason)) emit("sessionExpired");
    else error.value = api.message(reason);
  } finally {
    busy.value = false;
  }
}
async function load() {
  if (!tagOptions.value.length) tagOptions.value = await api.listTags();
  releases.value = await api.listSkills(query.value, tags.value);
  if (editor.value) drafts.value = await api.listRevisions();
  if (selected.value) versions.value = await api.history(selected.value);
}
function select(name: string) {
  return run(async () => {
    versions.value = await api.history(name);
    selected.value = name;
  });
}
function upload(version: string, file: File | FormData, tags: string[]) {
  return run(async () => {
    await api.upload(version, file, tags);
    await load();
    tab.value = "drafts";
    notice.value = "已生成草稿包，可以下载检查并发起审核。";
  });
}
async function confirm(title: string, detail: string, confirmText: string) {
  try {
    const confirmed = await useFunctionComponent({
      component: ConfirmSkillAction,
      props: { title, detail, confirmText, signal: lifetime.signal },
    });
    return confirmed === true && !lifetime.signal.aborted;
  } catch (reason) {
    if (reason === "cancel" || reason === "back") return false;
    throw reason;
  }
}
function review(draft: RevisionDto) {
  return run(async () => {
    if (
      !(await confirm(
        "提交 AI 审核",
        "技能包中符合大小限制的文本会发送给配置的 AI 服务。请先下载核对，确认内容可以送审。",
        "提交审核",
      ))
    )
      return;
    await api.review(draft.id);
    await load();
    notice.value = "AI 审核意见已记录。";
  });
}
function publish(draft: RevisionDto) {
  return run(async () => {
    if (
      !(await confirm(
        "发布技能包",
        `发布 ${draft.name} ${draft.version} 并将其设为默认版本？`,
        "发布版本",
      ))
    )
      return;
    await api.publish(draft);
    await load();
    notice.value = "版本已发布。";
  });
}
function activate(release: ReleaseDto) {
  return run(async () => {
    if (
      !(await confirm(
        "切换默认版本",
        `此后未指定版本的客户端将加载 ${release.name} ${release.version}。`,
        "切换版本",
      ))
    )
      return;
    await api.activate(release);
    await load();
    notice.value = "默认版本已切换。";
  });
}
onMounted(() => run(load));
</script>

<template>
  <main class="mx-auto grid max-w-6xl gap-6 px-5 py-8 sm:py-12" :aria-busy="busy">
    <div class="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
      <div>
        <h1 class="text-4xl font-bold tracking-tight sm:text-5xl">技能库</h1>
        <p class="mt-2 text-copy">查找已发布的技能包，查看审核和版本历史。</p>
      </div>
      <nav
        v-if="editor"
        class="flex gap-1 rounded-lg border border-line bg-white p-1"
        aria-label="技能库栏目"
      >
        <button
          type="button"
          class="rounded-md px-3 py-2 text-sm font-medium"
          :class="{ 'bg-leaf text-moss': tab === 'catalog' }"
          :aria-pressed="tab === 'catalog'"
          @click="tab = 'catalog'"
        >
          已发布
        </button>
        <button
          type="button"
          class="rounded-md px-3 py-2 text-sm font-medium"
          :class="{ 'bg-leaf text-moss': tab === 'drafts' }"
          :aria-pressed="tab === 'drafts'"
          @click="tab = 'drafts'"
        >
          草稿与审核
        </button>
      </nav>
    </div>
    <p
      v-if="error"
      role="alert"
      class="rounded-lg border border-warn/25 bg-white p-3 text-sm text-warn"
    >
      {{ error }}
    </p>
    <p v-if="notice" role="status" class="rounded-lg bg-leaf p-3 text-sm text-moss">{{ notice }}</p>

    <div v-if="tab === 'catalog'" class="grid items-start gap-5 lg:grid-cols-[1fr_22rem]">
      <section class="grid gap-3" aria-label="已发布技能">
        <SkillTagPicker v-model="tags" :options="tagOptions" legend="按标签筛选（全部匹配）" />
        <form class="flex gap-2" @submit.prevent="run(load)">
          <input
            v-model="query"
            class="min-w-0 flex-1 rounded-lg border border-line bg-white px-4 py-2"
            aria-label="搜索名称或简介"
            placeholder="搜索名称或简介"
          >
          <button
            type="submit"
            class="inline-flex items-center gap-1.5 rounded-lg bg-moss px-3 py-2 text-sm font-semibold text-white"
            :disabled="busy"
          >
            <Search :size="16" />
            搜索
          </button>
        </form>
        <p
          v-if="!releases.length"
          class="rounded-xl border border-line bg-white p-5 text-sm text-copy"
        >
          {{ busy ? "正在查询…" : "暂无匹配的已发布技能。" }}
        </p>
        <article
          v-for="release in releases"
          :key="release.name"
          class="rounded-xl border border-line bg-white p-5"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="font-mono text-lg font-semibold">{{ release.name }}</h2>
            <span class="rounded bg-leaf px-2 py-1 font-mono text-xs text-moss">{{
              release.version
            }}</span>
          </div>
          <SkillTagList :tags="release.tags" :options="tagOptions" />
          <p class="my-3 break-words text-sm leading-6 text-copy">{{ release.description }}</p>
          <div class="flex flex-wrap gap-3 text-sm font-semibold text-moss">
            <a :href="api.releaseDownloadUrl(release)" class="inline-flex items-center gap-1.5"
              ><Download :size="15" />
              下载 .skill</a
            >
            <button
              class="underline underline-offset-4"
              type="button"
              :disabled="busy"
              @click="select(release.name)"
            >
              版本历史
            </button>
          </div>
        </article>
      </section>
      <aside class="rounded-xl border border-line bg-white p-5">
        <h2 class="font-semibold">版本历史</h2>
        <p v-if="!selected" class="mt-2 text-sm text-copy">选择技能查看已发布版本。</p>
        <template v-else>
          <p class="mt-2 break-all font-mono text-sm text-copy">{{ selected }}</p>
          <ul class="mt-3 divide-y divide-line">
            <li
              v-for="release in versions"
              :key="release.version"
              class="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
            >
              <span class="font-mono">{{ release.version }}</span>
              <a :href="api.releaseDownloadUrl(release)" class="font-medium text-moss">下载</a>
              <span v-if="release.active" class="rounded bg-leaf px-2 py-0.5 text-moss">默认</span>
              <button
                v-else-if="publisher"
                class="rounded-md border border-line px-2 py-1"
                type="button"
                :disabled="busy"
                @click="activate(release)"
              >
                设为默认
              </button>
            </li>
          </ul>
        </template>
      </aside>
    </div>

    <div v-else class="grid items-start gap-5 lg:grid-cols-[20rem_1fr]">
      <UploadSkill :busy="busy" :options="tagOptions" @submit="upload" />
      <section class="grid gap-3" aria-label="草稿和审核">
        <p
          v-if="!drafts.length"
          class="rounded-xl border border-line bg-white p-5 text-sm text-copy"
        >
          暂无草稿。
        </p>
        <article
          v-for="draft in drafts"
          :key="draft.id"
          class="grid gap-3 rounded-xl border border-line bg-white p-5"
        >
          <h2 class="break-all font-mono text-lg font-semibold">
            {{ draft.name }} <span class="text-sm text-copy">{{ draft.version }}</span>
          </h2>
          <SkillTagList :tags="draft.tags" :options="tagOptions" />
          <p class="break-all font-mono text-xs text-copy">SHA-256 {{ draft.sha256 }}</p>
          <p
            v-if="draft.review"
            class="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-paper p-3 text-sm leading-6"
          >
            {{ draft.review }}
          </p>
          <p v-else class="text-sm text-copy">等待 AI 审核</p>
          <div class="flex flex-wrap items-center gap-3 text-sm">
            <a :href="api.draftDownloadUrl(draft.id)" class="font-medium text-moss">下载草稿包</a>
            <button
              v-if="!draft.review"
              type="button"
              class="rounded-lg border border-line px-3 py-1.5"
              :disabled="busy"
              @click="review(draft)"
            >
              发起审核
            </button>
            <button
              v-else-if="publisher"
              type="button"
              class="rounded-lg bg-moss px-3 py-1.5 font-semibold text-white"
              :disabled="busy"
              @click="publish(draft)"
            >
              发布
            </button>
          </div>
        </article>
      </section>
    </div>
  </main>
</template>
