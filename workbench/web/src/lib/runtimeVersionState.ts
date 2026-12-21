import type { RuntimeVersionReport } from "@shared/runtime-version-types";
import { ref } from "vue";
import { client } from "@/api";

const report = ref<RuntimeVersionReport | null>(null);
const loading = ref(false);
const failed = ref(false);
const loadedBuild = __WORKBENCH_BUILD__;

async function checkVersion() {
  if (loading.value || document.visibilityState === "hidden") return;
  loading.value = true;
  try {
    report.value = (
      await client.get<RuntimeVersionReport>("/runtime-version", { timeout: 5000 })
    ).data;
    failed.value = false;
  } catch {
    report.value = null;
    failed.value = true;
  } finally {
    loading.value = false;
  }
}

export function useRuntimeVersionState() {
  return { report, loading, failed, loadedBuild, checkVersion };
}
