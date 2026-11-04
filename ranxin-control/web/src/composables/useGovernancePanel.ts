import { computed, onMounted, ref, watch } from "vue";
import {
  deleteMcpProfile,
  getMcpCalls,
  getMcpJobs,
  getMcpProfiles,
  getMcpServices,
  getMcpTools,
  getRootApiKey,
  queueMcpSync,
  saveMcpProfile,
  setMcpSyncConfig,
} from "@/api";
import { currentUser } from "@/auth";
import type { McpCallDto, McpJobDto, McpProfileDto, McpServiceDto, McpToolDto } from "@/types/mcp";

export function useGovernancePanel(props: { mode: "sync" | "profiles" | "calls" }) {
  const services = ref<McpServiceDto[]>([]),
    tools = ref<McpToolDto[]>([]),
    profiles = ref<McpProfileDto[]>([]),
    jobs = ref<McpJobDto[]>([]),
    calls = ref<McpCallDto[]>([]);

  const loading = ref(false),
    busy = ref(false),
    error = ref(""),
    notice = ref(""),
    root = ref<{ id: number; key_prefix: string } | null>(null);

  const admin = computed(() => currentUser.value?.role === "super_admin");

  const selected = ref(0),
    interval = ref(0),
    useRoot = ref(false),
    offset = ref(0),
    status = ref("");

  const form = ref<McpProfileDto>({
    id: 0,
    slug: "",
    name: "",
    description: "",
    enabled: true,
    tool_ids: [],
    endpoint: "",
  });

  const dialog = ref(false),
    deleteTarget = ref<McpProfileDto | null>(null),
    config = ref<McpProfileDto | null>(null);

  const search = ref(""),
    available = computed(() =>
      tools.value.filter((t) =>
        `${t.name} ${t.service_name}`.toLowerCase().includes(search.value.toLowerCase()),
      ),
    );

  async function load() {
    loading.value = true;
    error.value = "";
    try {
      if (props.mode === "calls") {
        calls.value = (
          await getMcpCalls({ offset: offset.value, limit: 50, status: status.value || undefined })
        ).data;
        return;
      }
      const [s, t, p] = await Promise.all([getMcpServices(), getMcpTools(), getMcpProfiles()]);
      services.value = s.data;
      tools.value = t.data;
      profiles.value = p.data;
      if (props.mode === "sync") {
        jobs.value = (await getMcpJobs()).data;
        if (admin.value) root.value = (await getRootApiKey()).data;
        if (!selected.value) selected.value = services.value[0]?.id ?? 0;
        selectService();
      }
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
    } finally {
      loading.value = false;
    }
  }

  function selectService() {
    const s = services.value.find((s) => s.id === selected.value);
    interval.value = s?.sync_interval_seconds ?? 0;
    useRoot.value = !!s?.sync_key_id;
  }

  async function action(fn: () => Promise<unknown>, message: string) {
    if (busy.value) return;
    busy.value = true;
    error.value = "";
    notice.value = "";
    try {
      await fn();
      notice.value = message;
      await load();
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
    } finally {
      busy.value = false;
    }
  }

  async function sync() {
    await action(async () => {
      await setMcpSyncConfig(selected.value, {
        key_id: useRoot.value ? root.value?.id : null,
        interval_seconds: interval.value,
      });
      await queueMcpSync(selected.value);
    }, "同步任务已入队。请刷新查看采集结果。");
  }

  function edit(p?: McpProfileDto) {
    form.value = p
      ? { ...p, tool_ids: [...p.tool_ids] }
      : { id: 0, slug: "", name: "", description: "", enabled: true, tool_ids: [], endpoint: "" };
    dialog.value = true;
  }

  async function save() {
    await action(async () => {
      const { id, endpoint, ...body } = form.value;
      await saveMcpProfile(id, body);
      dialog.value = false;
    }, "工具组已保存，目录按每次请求的当前权限计算。");
  }

  async function remove() {
    const profile = deleteTarget.value;
    if (profile)
      await action(async () => {
        await deleteMcpProfile(profile.id);
        deleteTarget.value = null;
      }, "工具组已删除，旧入口不再可用。");
  }

  const clientConfig = computed(() =>
    JSON.stringify(
      {
        mcpServers: {
          [config.value?.slug ?? "profile"]: {
            type: "http",
            url: config.value?.endpoint,
            headers: { "X-API-Key": "<限定此工具组资源的 API Key>" },
          },
        },
      },
      null,
      2,
    ),
  );

  async function copy() {
    try {
      await navigator.clipboard.writeText(clientConfig.value);
      notice.value = "配置已复制，使用前替换 Key。";
    } catch {
      error.value = "无法自动复制，请手动选中配置。";
    }
  }

  watch(
    () => props.mode,
    () => {
      offset.value = 0;
      notice.value = "";
      error.value = "";
      config.value = null;
      load();
    },
  );

  onMounted(load);
  return {
    calls,
    loading,
    offset,
    status,
    load,
    busy,
    error,
    notice,
    form,
    dialog,
    search,
    available,
    save,
    services,
    profiles,
    jobs,
    root,
    admin,
    selected,
    interval,
    useRoot,
    deleteTarget,
    config,
    selectService,
    sync,
    edit,
    remove,
    clientConfig,
    copy,
  };
}
