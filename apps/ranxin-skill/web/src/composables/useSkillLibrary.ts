import { useFunctionComponent } from "@stardev/fn-component-gen";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import * as api from "@/api";
import { filterReleases } from "@/lib/skillAnalytics";
import ConfirmSkillAction from "@/popup/skill/ConfirmSkillAction.vue";
import type {
  ArchivedSkillDto,
  DestinationDto,
  FolderDto,
  ReleaseDto,
  RevisionDto,
  SkillTab,
  TagDto,
  UserDto,
} from "@/types/skill";

export function useSkillLibrary(user: UserDto, onSessionExpired: () => void) {
  const editor = computed(() => user.role !== "viewer");
  const publisher = computed(() => user.role === "super_admin");
  const tab = ref<SkillTab>("catalog");
  const query = ref("");
  const folders = ref<FolderDto[]>([]);
  const folderId = ref("");
  const tags = ref<string[]>([]);
  const tagOptions = ref<TagDto[]>([]);
  const catalog = ref<ReleaseDto[]>([]);
  const drafts = ref<RevisionDto[]>([]);
  const archived = ref<ArchivedSkillDto[]>([]);
  const versions = ref<ReleaseDto[]>([]);
  const selected = ref("");
  const folderCounts = ref<Record<string, number>>({});
  const busy = ref(false);
  const loaded = ref(false);
  const error = ref("");
  const notice = ref("");
  const lifetime = new AbortController();

  onBeforeUnmount(() => lifetime.abort());

  const selectedFolder = computed(() =>
    folders.value.find((folder) => folder.id === folderId.value),
  );
  const filteredReleases = computed(() => filterReleases(catalog.value, query.value, tags.value));
  const tagCounts = computed(() => {
    const counts: Record<string, number> = {};
    for (const release of catalog.value) {
      for (const tag of release.tags) counts[tag] = (counts[tag] ?? 0) + 1;
    }
    return counts;
  });

  async function run(action: () => Promise<void>): Promise<boolean> {
    if (busy.value) return false;
    busy.value = true;
    error.value = "";
    notice.value = "";
    try {
      await action();
      return true;
    } catch (reason) {
      if (api.unauthorized(reason)) onSessionExpired();
      else error.value = api.message(reason);
      return false;
    } finally {
      busy.value = false;
    }
  }

  async function refreshCounts(list: FolderDto[]) {
    const results = await Promise.allSettled(
      list.map(async (folder) => ({
        id: folder.id,
        count: (await api.listSkills("", [], folder.id)).length,
      })),
    );
    const next = { ...folderCounts.value };
    for (const result of results) {
      if (result.status === "fulfilled") next[result.value.id] = result.value.count;
    }
    folderCounts.value = next;
  }

  async function load() {
    if (!tagOptions.value.length) tagOptions.value = await api.listTags();
    const nextFolders = await api.listFolders();
    folders.value = nextFolders;
    if (!nextFolders.some((folder) => folder.id === folderId.value)) {
      folderId.value = nextFolders[0]?.id ?? "";
    }
    catalog.value = folderId.value ? await api.listSkills("", [], folderId.value) : [];
    if (folderId.value) {
      folderCounts.value = { ...folderCounts.value, [folderId.value]: catalog.value.length };
    }
    drafts.value = editor.value && folderId.value ? await api.listRevisions(folderId.value) : [];
    archived.value =
      tab.value === "archived" && folderId.value ? await api.listArchived(folderId.value) : [];
    versions.value = selected.value ? await api.history(selected.value) : [];
  }

  async function confirmAction(title: string, detail: string, confirmText: string) {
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

  function select(name: string) {
    return run(async () => {
      versions.value = await api.history(name);
      selected.value = name;
    });
  }

  function closeDetail() {
    selected.value = "";
    versions.value = [];
  }

  function selectTab(next: SkillTab) {
    if (next === tab.value) return;
    tab.value = next;
    closeDetail();
    archived.value = [];
    void run(load);
  }

  function selectFolder(id: string) {
    if (id === folderId.value) return;
    folderId.value = id;
    closeDetail();
    archived.value = [];
    void run(load);
  }

  function toggleTag(id: string) {
    tags.value = tags.value.includes(id)
      ? tags.value.filter((tag) => tag !== id)
      : [...tags.value, id];
  }

  function clearFilters() {
    query.value = "";
    tags.value = [];
  }

  function upload(
    version: string,
    file: File | FormData,
    tagIds: string[],
    destination: DestinationDto,
  ) {
    return run(async () => {
      const draft = await api.upload(version, file, tagIds, destination);
      closeDetail();
      folderId.value = draft.folder_id;
      tab.value = "drafts";
      await load();
      notice.value = draft.published
        ? "上传校验通过，该版本已自动发布。"
        : "草稿包已生成，可在草稿列表中审阅和发布。";
    });
  }

  function publish(draft: RevisionDto) {
    return run(async () => {
      if (
        !(await confirmAction(
          "发布技能包",
          `发布 ${draft.name} ${draft.version} 并将其设为默认版本？`,
          "发布版本",
        ))
      )
        return;
      await api.publish(draft);
      await load();
      void refreshCounts(folders.value);
      notice.value = `${draft.name} ${draft.version} 已发布。`;
    });
  }

  function deleteDraft(draft: RevisionDto) {
    return run(async () => {
      if (
        !(await confirmAction(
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
      if (!(await confirmAction(title, detail, title))) return;
      if (archive) {
        await api.archiveSkill(name);
        if (selected.value === name) closeDetail();
      } else {
        await api.restoreSkill(name);
        archived.value = archived.value.filter((item) => item.name !== name);
      }
      await load();
      void refreshCounts(folders.value);
      notice.value = archive ? "技能已归档。" : "技能已恢复。";
    });
  }

  function activate(release: ReleaseDto) {
    return run(async () => {
      if (
        !(await confirmAction(
          "切换默认版本",
          `此后未指定版本的客户端将加载 ${release.name} ${release.version}。`,
          "切换版本",
        ))
      )
        return;
      await api.activate(release);
      await load();
      notice.value = `默认版本已切换为 ${release.version}。`;
    });
  }

  function saveTags(name: string, nextTags: string[]) {
    return run(async () => {
      await api.updateSkillTags(name, nextTags);
      await load();
      notice.value = `${name} 的标签已更新。`;
    });
  }

  function saveFolderDescription(id: string, description: string) {
    return run(async () => {
      await api.updateFolderDescription(id, description);
      await load();
      notice.value = "空间收录说明已更新。";
    });
  }

  onMounted(async () => {
    await run(load);
    loaded.value = true;
    void refreshCounts(folders.value);
  });

  return {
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
  };
}
