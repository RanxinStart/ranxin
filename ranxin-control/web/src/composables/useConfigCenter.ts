import { computed, onMounted, ref } from "vue";
import {
  applyGatewayConfig,
  getConfigPreview,
  getConfigVersion,
  getConfigVersions,
  rollbackGatewayConfig,
} from "@/api";
import type { ConfigVersionDetailDto, ConfigVersionDto } from "@/types/config";
import { type DiffLine, diffLines } from "@/utils/diff";

export function useConfigCenter() {
  const preview = ref("");

  const previewHash = ref("");

  const changed = ref(false);

  const loading = ref(false);

  const applying = ref(false);

  const error = ref("");

  const success = ref("");

  const versions = ref<ConfigVersionDto[]>([]);

  const applyDialogOpen = ref(false);

  const rollbackDialogOpen = ref(false);

  const rollbackLoading = ref(false);

  const rollbackTargetId = ref<number | null>(null);

  const versionModal = ref({
    open: false,
    loading: false,
    error: "",
    tab: "content" as "content" | "diff",
    data: null as ConfigVersionDetailDto | null,
  });

  async function loadPreview() {
    loading.value = true;
    error.value = "";
    try {
      const res = await getConfigPreview();
      preview.value = res.data.content;
      previewHash.value = res.data.version_hash;
      changed.value = res.data.changed;
    } catch (e) {
      error.value = e instanceof Error ? e.message : "请求失败";
    } finally {
      loading.value = false;
    }
  }

  async function applyConfig() {
    applying.value = true;
    error.value = "";
    success.value = "";
    try {
      await applyGatewayConfig();
      success.value = "配置已应用并重载 Gateway";
      await loadVersions();
      await loadPreview();
    } catch (e) {
      error.value = e instanceof Error ? e.message : "请求失败";
    } finally {
      applying.value = false;
      applyDialogOpen.value = false;
    }
  }

  function askRollback(id: number) {
    rollbackTargetId.value = id;
    rollbackDialogOpen.value = true;
  }

  async function doRollback() {
    if (rollbackTargetId.value === null || rollbackLoading.value) return;
    rollbackLoading.value = true;
    error.value = "";
    success.value = "";
    try {
      await rollbackGatewayConfig(rollbackTargetId.value);
      success.value = "已回滚到选中版本";
      await loadVersions();
      await loadPreview();
    } catch (e) {
      error.value = e instanceof Error ? e.message : "请求失败";
    } finally {
      rollbackLoading.value = false;
      rollbackDialogOpen.value = false;
      rollbackTargetId.value = null;
    }
  }

  async function loadVersions() {
    try {
      const res = await getConfigVersions();
      versions.value = res.data;
    } catch (e) {
      error.value = e instanceof Error ? e.message : "请求失败";
    }
  }

  async function openVersion(version: ConfigVersionDto) {
    versionModal.value.open = true;
    versionModal.value.loading = true;
    versionModal.value.error = "";
    versionModal.value.tab = "content";
    versionModal.value.data = null;
    loadPreview();
    try {
      const res = await getConfigVersion(version.id);
      versionModal.value.data = res.data;
    } catch (e) {
      versionModal.value.error = e instanceof Error ? e.message : "请求失败";
    } finally {
      versionModal.value.loading = false;
    }
  }

  function closeVersion() {
    versionModal.value.open = false;
    versionModal.value.data = null;
    versionModal.value.error = "";
  }

  const versionDiff = computed<DiffLine[]>(() => {
    if (!versionModal.value.data) return [];
    return diffLines(versionModal.value.data.content, preview.value);
  });

  const versionDiffChanged = computed(() =>
    versionDiff.value.some((line) => line.type !== "context"),
  );

  function diffLineClass(line: DiffLine) {
    switch (line.type) {
      case "add":
        return "bg-rx-success-muted text-rx-text";
      case "del":
        return "bg-rx-danger-muted text-rx-text";
      default:
        return "text-rx-text-secondary";
    }
  }

  function diffLinePrefix(line: DiffLine) {
    if (line.type === "add") return "+";
    if (line.type === "del") return "-";
    return " ";
  }

  onMounted(() => {
    loadPreview();
    loadVersions();
  });
  return {
    loading,
    error,
    success,
    versionModal,
    closeVersion,
    versionDiff,
    versionDiffChanged,
    diffLineClass,
    diffLinePrefix,
    preview,
    changed,
    applying,
    versions,
    applyDialogOpen,
    rollbackDialogOpen,
    rollbackLoading,
    loadPreview,
    applyConfig,
    askRollback,
    doRollback,
    openVersion,
  };
}
