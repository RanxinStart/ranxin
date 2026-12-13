<script setup lang="ts">
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import * as api from "@/api";
import ArchivedSkillList from "@/components/ArchivedSkillList.vue";
import AutoPublishSettings from "@/components/AutoPublishSettings.vue";
import FolderWorkspace from "@/components/FolderWorkspace.vue";
import SkillDraftList from "@/components/SkillDraftList.vue";
import SkillLibraryTabs from "@/components/SkillLibraryTabs.vue";
import SkillReleaseCards from "@/components/SkillReleaseCards.vue";
import SkillTagPicker from "@/components/SkillTagPicker.vue";
import SkillVersionHistory from "@/components/SkillVersionHistory.vue";
import UploadSkill from "@/components/UploadSkill.vue";
import ConfirmSkillAction from "@/popup/skill/ConfirmSkillAction.vue";
import type {
  ArchivedSkillDto,
  DestinationDto,
  FolderDto,
  ReleaseDto,
  RevisionDto,
  TagDto,
  UserDto,
} from "@/types/skill";

const props = defineProps<{ user: UserDto }>();
const emit = defineEmits<{ sessionExpired: [] }>();
const editor = computed(() => props.user.role !== "viewer");
const publisher = computed(() => props.user.role === "super_admin");
const tab = ref<"catalog" | "drafts" | "archived">("catalog");
const query = ref("");
const folders = ref<FolderDto[]>([]);
const folderId = ref("");
const tags = ref<string[]>([]);
const tagOptions = ref<TagDto[]>([]);
const releases = ref<ReleaseDto[]>([]);
const drafts = ref<RevisionDto[]>([]);
const archived = ref<ArchivedSkillDto[]>([]);
const versions = ref<ReleaseDto[]>([]);
const selected = ref("");
const versionHistory = ref<InstanceType<typeof SkillVersionHistory> | null>(null);
const busy = ref(false);
const error = ref("");
const notice = ref("");
const INSTALL_URL = `${window.location.origin}/skill/install`;
const INSTALL_HINT = `请安装 Ranxin 技能库主技能（ranxin-skill）：
GET ${INSTALL_URL}
响应是 type=skill.install 的安装描述：按 files[].path 写入当前客户端技能目录下的 ranxin-skill/ 根目录，SKILL.md 与 scripts/agent-call.sh 全文写入，脚本加可执行位。已安装则覆盖同路径文件，不删除本地额外文件；路径含绝对路径、.. 或盘符时中止。`;

async function copyInstall() {
  error.value = "";
  notice.value = "";
  try {
    await navigator.clipboard.writeText(INSTALL_HINT);
    notice.value = "安装指令已复制，粘贴给 Agent 即可安装或更新主技能。";
  } catch {
    // 非安全上下文没有 clipboard API，退回隐藏文本框选中复制。
    const area = document.createElement("textarea");
    area.value = INSTALL_HINT;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const copied = document.execCommand("copy");
    document.body.removeChild(area);
    if (copied) notice.value = "安装指令已复制，粘贴给 Agent 即可安装或更新主技能。";
    else error.value = `复制失败，请手动请求 ${INSTALL_URL}`;
  }
}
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
  folders.value = await api.listFolders();
  folderId.value ||= folders.value[0]?.id ?? "";
  if (folderId.value)
    releases.value = await api.listSkills(query.value, tags.value, folderId.value);
  if (editor.value && folderId.value) drafts.value = await api.listRevisions(folderId.value);
  if (tab.value === "archived" && folderId.value)
    archived.value = await api.listArchived(folderId.value);
  if (selected.value) versions.value = await api.history(selected.value);
}
function select(name: string) {
  return run(async () => {
    versions.value = await api.history(name);
    selected.value = name;
    await nextTick();
    versionHistory.value?.focusHistory();
  });
}
function closeHistory() {
  document
    .querySelector<HTMLElement>('[aria-controls="skill-versions"][aria-pressed="true"]')
    ?.focus();
  selected.value = "";
  versions.value = [];
}
function upload(
  version: string,
  file: File | FormData,
  tags: string[],
  destination: DestinationDto,
) {
  return run(async () => {
    const draft = await api.upload(version, file, tags, destination);
    folderId.value = draft.folder_id;
    selected.value = "";
    versions.value = [];
    await load();
    tab.value = "drafts";
    notice.value = draft.published ? "该版本已发布。" : "已生成草稿包。";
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
function deleteDraft(draft: RevisionDto) {
  return run(async () => {
    if (
      !(await confirm(
        "删除草稿",
        `删除 ${draft.name} ${draft.version} 的全部草稿修订？此操作无法撤销。`,
        "删除草稿",
      ))
    )
      return;
    await api.deleteDraft(draft.id);
    drafts.value = drafts.value.filter(({ id }) => id !== draft.id);
    notice.value = "草稿已删除。";
  });
}
function changeArchive(name: string, archive: boolean) {
  return run(async () => {
    const title = archive ? "归档整个技能" : "恢复技能";
    const detail = archive
      ? `归档 ${name} 的全部版本和草稿？目录及 HTTP Agent API 将无法访问，恢复后可继续使用。`
      : `恢复 ${name} 的已发布版本和草稿？原默认版本将重新可用。`;
    if (!(await confirm(title, detail, title))) return;
    if (archive) {
      await api.archiveSkill(name);
      if (selected.value === name) {
        selected.value = "";
        versions.value = [];
      }
    } else {
      await api.restoreSkill(name);
      archived.value = archived.value.filter((item) => item.name !== name);
    }
    await load();
    notice.value = archive ? "技能已归档。" : "技能已恢复。";
  });
}
function selectTab(next: typeof tab.value) {
  tab.value = next;
  if (next !== "archived") return;
  archived.value = [];
  return run(load);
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
function selectFolder(id: string) {
  folderId.value = id;
  archived.value = [];
  selected.value = "";
  versions.value = [];
  void run(load);
}
const tagDraft = ref<string[] | null>(null);
watch(
  () => selected.value,
  () => {
    tagDraft.value = null;
  },
);

function saveFolderDescription(id: string, description: string) {
  return run(async () => {
    await api.updateFolderDescription(id, description);
    await load();
  });
}

function saveSkillTags() {
  const current = selected.value;
  const next = tagDraft.value;
  if (!current || !next?.length) return;
  return run(async () => {
    await api.updateSkillTags(current, next);
    tagDraft.value = null;
    await load();
  });
}

onMounted(() => run(load));
</script>

<template>
  <main class="mx-auto grid max-w-[100rem] gap-6 px-4 py-6 sm:px-6 sm:py-9" :aria-busy="busy">
    <div
      class="flex flex-wrap items-end justify-between gap-4 rounded-4xl border-2 border-line bg-candy-yellow p-5 shadow-[0_5px_0_var(--color-line)] sm:p-8"
    >
      <div>
        <h1 class="text-3xl font-black tracking-tight sm:text-5xl">技能卡册</h1>
        <p class="mt-2 text-copy">按项目查找技能，查看可用版本。</p>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-full border-2 border-line bg-candy-mint px-3 py-2 text-sm font-bold text-ink shadow-[0_2px_0_var(--color-line)]"
          title="复制安装指令；GET /skill/install 返回完整技能文件，安装与更新使用同一地址"
          @click="copyInstall"
        >
          复制到AGENT安装主技能
        </button>
        <SkillLibraryTabs
          v-if="editor"
          :tab="tab"
          :publisher="publisher"
          :busy="busy"
          @select="selectTab"
        />
      </div>
    </div>
    <p
      v-if="error"
      role="alert"
      class="rounded-lg border border-warn/25 bg-white p-3 text-sm text-warn"
    >
      {{ error }}
    </p>
    <p v-if="notice" role="status" class="rounded-lg bg-leaf p-3 text-sm text-moss">{{ notice }}</p>

    <FolderWorkspace
      v-model="folderId"
      :folders="folders"
      :tag-options="tagOptions"
      :can-import="editor"
      :busy="busy"
      @select="selectFolder"
      @imported="run(load)"
      @describe="saveFolderDescription"
    />
    <AutoPublishSettings v-if="tab === 'drafts' && publisher" />
    <div v-if="tab === 'catalog'">
      <section
        class="grid min-w-0 gap-4 rounded-3xl border-2 border-line bg-cream p-4 shadow-[0_4px_0_var(--color-line)] sm:p-5"
        aria-label="已发布技能"
      >
        <SkillTagPicker v-model="tags" :options="tagOptions" legend="按标签筛选（全部匹配）" />
        <form class="flex gap-2" @submit.prevent="run(load)">
          <input
            v-model="query"
            class="min-w-0 flex-1 rounded-full border-2 border-line bg-white px-4 py-2"
            aria-label="搜索名称或简介"
            placeholder="搜索名称或简介"
          >
          <button
            type="submit"
            class="inline-flex items-center gap-1.5 rounded-full border-2 border-line bg-leaf px-3 py-2 text-sm font-bold text-ink"
            :disabled="busy"
          >
            搜索
          </button>
        </form>
        <p
          v-if="!releases.length"
          class="rounded-xl border border-line bg-white p-5 text-sm text-copy"
        >
          {{ busy ? "正在查询…" : "暂无匹配的已发布技能。" }}
        </p>
        <SkillReleaseCards
          v-else
          :releases="releases"
          :tag-options="tagOptions"
          :selected="selected"
          :busy="busy"
          @select="select"
        />
      </section>
      <div v-if="editor && selected" class="my-3 flex flex-wrap items-center gap-3 text-sm">
        <button
          v-if="!tagDraft"
          type="button"
          class="rounded-full border border-line px-3 py-2"
          :disabled="busy"
          @click="tagDraft = [...(versions[0]?.tags ?? [])]"
        >
          编辑 {{ selected }} 的标签
        </button>
        <form v-else class="grid gap-2" @submit.prevent="saveSkillTags">
          <SkillTagPicker
            v-model="tagDraft"
            :options="tagOptions"
            legend="编辑技能标签（至少选择一项）"
          />
          <div class="flex gap-3">
            <button type="submit" :disabled="busy || !tagDraft.length">保存标签</button>
            <button type="button" @click="tagDraft = null">取消</button>
          </div>
        </form>
      </div>
      <SkillVersionHistory
        v-if="selected"
        ref="versionHistory"
        :selected="selected"
        :versions="versions"
        :publisher="publisher"
        :busy="busy"
        @activate="activate"
        @close="closeHistory"
        @archive="changeArchive($event, true)"
      />
    </div>

    <ArchivedSkillList
      v-else-if="tab === 'archived'"
      :skills="archived"
      :busy="busy"
      @restore="changeArchive($event, false)"
    />
    <div v-else class="grid items-start gap-5 lg:grid-cols-[20rem_1fr]">
      <UploadSkill :busy="busy" :options="tagOptions" :folders="folders" @submit="upload" />
      <SkillDraftList
        :drafts="drafts"
        :tag-options="tagOptions"
        :busy="busy"
        :publisher="publisher"
        @publish="publish"
        @delete="deleteDraft"
        @archive="changeArchive($event, true)"
      />
    </div>
  </main>
</template>
