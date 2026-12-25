<script setup lang="ts">
import { CheckCircle2, X } from "@lucide/vue";
import { useLocalStorage, useTimeoutFn } from "@vueuse/core";
import { computed, ref, watch } from "vue";
import FolderRail from "@/components/layout/FolderRail.vue";
import ArchivedSkillList from "@/components/skill/ArchivedSkillList.vue";
import AutoPublishSettings from "@/components/skill/AutoPublishSettings.vue";
import FolderWorkspace from "@/components/skill/FolderWorkspace.vue";
import ManualCopyCard from "@/components/skill/ManualCopyCard.vue";
import SkillCatalogResults from "@/components/skill/SkillCatalogResults.vue";
import SkillCatalogToolbar from "@/components/skill/SkillCatalogToolbar.vue";
import SkillDraftList from "@/components/skill/SkillDraftList.vue";
import SkillOverview from "@/components/skill/SkillOverview.vue";
import SkillVersionHistory from "@/components/skill/SkillVersionHistory.vue";
import UploadSkill from "@/components/skill/UploadSkill.vue";
import { useSkillCopy } from "@/composables/useSkillCopy";
import { useSkillLibrary } from "@/composables/useSkillLibrary";
import type { CatalogLayout, UserDto } from "@/types/skill";

const props = defineProps<{ user: UserDto }>();
const emit = defineEmits<{ sessionExpired: [] }>();

const {
  editor,
  publisher,
  tab,
  query,
  folders,
  folderId,
  tags,
  tagOptions,
  catalog,
  drafts,
  archived,
  versions,
  selected,
  folderCounts,
  busy,
  loaded,
  error,
  notice,
  selectedFolder,
  filteredReleases,
  tagCounts,
  run,
  load,
  select,
  closeDetail,
  selectTab,
  selectFolder,
  toggleTag,
  clearFilters,
  upload,
  publish,
  deleteDraft,
  changeArchive,
  activate,
  saveTags,
  saveFolderDescription,
} = useSkillLibrary(props.user, () => emit("sessionExpired"));

const layout = useLocalStorage<CatalogLayout>("ranxin-skill-catalog-view", "grid");
const sortBy = ref<"name" | "recent">("name");
const { copiedKey, copiedInstall, manualCopy, copySkill, copyInstall } = useSkillCopy(notice);
const noticeTimer = useTimeoutFn(
  () => {
    notice.value = "";
  },
  4500,
  { immediate: false },
);

watch(notice, (value) => {
  if (value) noticeTimer.start();
  else noticeTimer.stop();
});

const activeFilterCount = computed(() => (query.value.trim() ? 1 : 0) + tags.value.length);
const sortedReleases = computed(() => {
  const list = [...filteredReleases.value];
  if (sortBy.value === "recent") {
    return list.sort(
      (a, b) =>
        Date.parse(b.published_at) - Date.parse(a.published_at) || a.name.localeCompare(b.name),
    );
  }
  return list.sort((a, b) => a.name.localeCompare(b.name));
});

function goUpload() {
  selectTab("drafts");
  setTimeout(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("upload-skill")?.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "start",
    });
  }, 120);
}
</script>

<template>
  <div
    class="fixed inset-x-0 top-0 z-[70] h-0.5 bg-accent transition-opacity duration-200"
    :class="busy ? 'opacity-100' : 'opacity-0'"
    aria-hidden="true"
  />

  <main class="shell-container pt-4 pb-16" :aria-busy="busy">
    <div
      v-if="error"
      role="alert"
      class="mb-4 flex items-start justify-between gap-3 rounded-xl border border-bad/25 bg-bad-soft px-4 py-3 text-sm text-bad"
    >
      <span>{{ error }}</span>
      <button
        type="button"
        class="shrink-0 rounded p-0.5 hover:bg-bad/10"
        aria-label="关闭错误提示"
        @click="error = ''"
      >
        <X :size="16" />
      </button>
    </div>

    <div class="workspace-shell">
      <FolderRail
        :folders="folders"
        :folder-id="folderId"
        :counts="folderCounts"
        :active-tab="tab"
        :draft-count="drafts.length"
        :copied-install="copiedInstall"
        :busy="busy"
        @select-folder="selectFolder"
        @copy-install="copyInstall"
      />

      <div class="min-w-0 space-y-3.5">
        <SkillOverview
          v-if="tab === 'catalog'"
          :folder="selectedFolder"
          :catalog="catalog"
          :filtered-count="filteredReleases.length"
          :folders-count="folders.length"
          :tag-options="tagOptions"
          :selected-tags="tags"
          :editor="editor"
          :copied-install="copiedInstall"
          :busy="busy"
          @toggle-tag="toggleTag"
          @copy-install="copyInstall"
          @go-upload="goUpload"
          @select="select"
        />
        <section v-else class="hero-deck rounded-[20px] px-5 py-4 text-white">
          <p class="font-mono text-[10px] tracking-widest text-cyan-300/80 uppercase">
            {{ tab === "drafts" ? "Pipeline · 草稿流水线" : "Archive · 归档存储" }}
          </p>
          <h1 class="mt-1 text-xl font-semibold tracking-tight">
            {{ tab === "drafts" ? "草稿与发布管理" : "归档回收站" }}
          </h1>
          <p class="mt-1 text-xs text-indigo-100/70">当前空间：{{ selectedFolder?.name ?? "—" }}</p>
        </section>

        <SkillCatalogToolbar
          v-model:query="query"
          v-model:tags="tags"
          v-model:sort-by="sortBy"
          v-model:layout="layout"
          :tab="tab"
          :editor="editor"
          :publisher="publisher"
          :published-count="catalog.length"
          :draft-count="drafts.length"
          :archived-count="tab === 'archived' ? archived.length : null"
          :busy="busy"
          :tag-options="tagOptions"
          :tag-counts="tagCounts"
          @select-tab="selectTab"
          @refresh="void run(load)"
        />

        <AutoPublishSettings v-if="tab === 'drafts' && publisher" />

        <FolderWorkspace
          v-model="folderId"
          :folders="folders"
          :tag-options="tagOptions"
          :can-import="editor"
          :busy="busy"
          @imported="void run(load)"
          @describe="saveFolderDescription"
        />

        <SkillCatalogResults
          v-if="tab === 'catalog'"
          :releases="sortedReleases"
          :total-count="catalog.length"
          :active-filter-count="activeFilterCount"
          :loaded="loaded"
          :busy="busy"
          :layout="layout"
          :selected="selected"
          :tag-options="tagOptions"
          :copied-key="copiedKey"
          @select="select"
          @copy="copySkill"
          @clear-filters="clearFilters"
        />

        <div
          v-else-if="tab === 'drafts'"
          class="grid items-start gap-5 xl:grid-cols-[20.5rem_minmax(0,1fr)]"
        >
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

        <ArchivedSkillList
          v-else-if="tab === 'archived'"
          :skills="archived"
          :busy="busy"
          @restore="changeArchive($event, false)"
        />
      </div>
    </div>

    <SkillVersionHistory
      v-if="selected"
      :selected="selected"
      :versions="versions"
      :tag-options="tagOptions"
      :publisher="publisher"
      :can-edit-tags="editor"
      :busy="busy"
      :copied-key="copiedKey"
      :save-tags="saveTags"
      @activate="activate"
      @close="closeDetail"
      @archive="changeArchive($event, true)"
      @copy="copySkill"
    />

    <Transition
      enter-active-class="transition duration-150"
      enter-from-class="opacity-0 translate-y-2"
      enter-to-class="opacity-100 translate-y-0"
    >
      <div
        v-if="notice"
        role="status"
        aria-live="polite"
        class="fixed right-4 bottom-4 z-[65] flex max-w-md items-start gap-2.5 rounded-xl border border-good/25 bg-surface px-4 py-3 text-xs leading-5 text-ink shadow-[0_12px_36px_-12px_rgb(17_22_30/30%)] sm:right-6 sm:bottom-6"
      >
        <CheckCircle2 :size="17" class="mt-0.5 shrink-0 text-good" />
        <span class="min-w-0 flex-1">{{ notice }}</span>
        <button
          type="button"
          class="shrink-0 text-muted hover:text-ink"
          aria-label="关闭提示"
          @click="notice = ''"
        >
          <X :size="14" />
        </button>
      </div>
    </Transition>

    <ManualCopyCard v-if="manualCopy" :text="manualCopy" @close="manualCopy = ''" />
  </main>
</template>
