import { useDocumentVisibility, useIntervalFn } from "@vueuse/core";
import { computed, onBeforeUnmount, onMounted, shallowRef } from "vue";

type Build = { fingerprint: string; version: string; builtAt: string };

export function useSamplePreviewBuild(url?: URL) {
  const enabled = url?.pathname === "/files/projects/live-app-sample/html/checklist.html";
  const current = shallowRef<Build>();
  const latest = shallowRef<Build>();
  const visibility = useDocumentVisibility();
  const next = computed(() =>
    current.value && latest.value && current.value.fingerprint !== latest.value.fingerprint
      ? latest.value
      : undefined,
  );
  let generation = 0;
  let stopped = false;
  let loading = false;
  let polling = false;

  async function read(): Promise<Build | undefined> {
    try {
      const response = await fetch("/api/previews/live-app-sample/build", {
        cache: "no-store",
        signal: AbortSignal.timeout(2000),
      });
      if (!response.ok) return;
      const { build } = (await response.json()) as { build?: Build };
      if (
        build &&
        /^[a-f0-9]{64}$/.test(build.fingerprint) &&
        typeof build.version === "string" &&
        build.version.length > 0 &&
        build.version.length <= 20 &&
        typeof build.builtAt === "string" &&
        Number.isFinite(Date.parse(build.builtAt))
      )
        return build;
    } catch {}
  }

  async function check() {
    if (stopped || loading || polling || visibility.value !== "visible") return;
    polling = true;
    const turn = generation;
    try {
      const observed = await read();
      if (!stopped && turn === generation) latest.value = observed;
    } finally {
      polling = false;
    }
  }

  async function load(update: () => Promise<void>) {
    if (!enabled) return update();
    const turn = ++generation;
    loading = true;
    try {
      const before = await read();
      if (stopped) return;
      await update();
      const after = await read();
      if (stopped || turn !== generation) return;
      latest.value = after;
      // 刷新期间若正好又构建过，不把未核实的版本写成当前版。
      current.value =
        before &&
        after &&
        before.fingerprint === after.fingerprint &&
        before.builtAt === after.builtAt
          ? after
          : undefined;
    } finally {
      loading = false;
    }
  }

  const { pause, resume } = useIntervalFn(() => void check(), 3000, { immediate: false });
  onMounted(() => {
    if (enabled) resume();
  });
  onBeforeUnmount(() => {
    stopped = true;
    pause();
  });

  return { enabled, current, next, load };
}
