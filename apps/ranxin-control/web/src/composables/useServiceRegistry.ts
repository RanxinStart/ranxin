import { computed, onMounted, ref } from "vue";
import {
  createMcpService,
  getMcpServices,
  getProjects,
  unregisterMcpService,
  updateMcpService,
} from "@/api";
import { currentUser } from "@/auth";
import type { McpServiceDto, McpServiceRequestDto } from "@/types/mcp";

export function useServiceRegistry() {
  const services = ref<McpServiceDto[]>([]);

  const projects = ref<Array<{ id: number; name: string; display_name: string; domain: string }>>(
    [],
  );

  const loading = ref(false),
    saving = ref(false),
    error = ref(""),
    formError = ref(""),
    search = ref("");

  const editing = ref<McpServiceDto | null>(null),
    selected = ref<McpServiceDto | null>(null);

  const formDialog = ref(false),
    detailDialog = ref(false);

  const canManage = computed(() => currentUser.value?.role === "super_admin");

  const blank = (): McpServiceRequestDto => ({
    project_id: 0,
    name: "",
    server_name: "",
    endpoint: "",
    target: "",
    resource: "",
    enabled: true,
    description: null,
  });

  const form = ref<McpServiceRequestDto>(blank());

  const confirmUnregister = ref(false),
    removing = ref(false);

  const filtered = computed(() =>
    services.value.filter((s) =>
      `${s.name} ${s.project_name} ${s.endpoint} ${s.target}`
        .toLowerCase()
        .includes(search.value.toLowerCase()),
    ),
  );

  const health = (status: string) =>
    ({ unknown: "未检测", ok: "通过", error: "失败", never: "未同步", stale: "旧快照待复核" })[
      status
    ] ?? status;

  async function load() {
    loading.value = true;
    error.value = "";
    try {
      const [s, p] = await Promise.all([getMcpServices(), getProjects()]);
      services.value = s.data;
      projects.value = p.data;
    } catch (e: unknown) {
      error.value = e instanceof Error ? e.message : "读取注册表失败";
    } finally {
      loading.value = false;
    }
  }

  function openForm(service?: McpServiceDto) {
    if (!canManage.value) return;
    editing.value = service ?? null;
    formError.value = "";
    Object.assign(
      form.value,
      service
        ? {
            project_id: service.project_id,
            name: service.name,
            server_name: service.server_name,
            endpoint: service.endpoint,
            target: service.target,
            resource: service.resource,
            enabled: service.enabled,
            description: service.description,
          }
        : blank(),
    );
    if (!service && projects.value[0]) {
      form.value.project_id = projects.value[0].id;
      fillProjectUrl();
    }
    formDialog.value = true;
  }

  function fillProjectUrl() {
    const project = projects.value.find((p) => p.id === form.value.project_id);
    if (project) {
      form.value.endpoint = `https://${project.domain}/mcp/`;
      form.value.resource = form.value.endpoint;
    }
  }

  async function save() {
    if (saving.value) return;
    saving.value = true;
    formError.value = "";
    try {
      const response = editing.value
        ? await updateMcpService(editing.value.id, { ...form.value })
        : await createMcpService({ ...form.value });
      services.value = [
        ...services.value.filter((s) => s.id !== response.data.id),
        response.data,
      ].sort((a, b) => a.name.localeCompare(b.name));
      formDialog.value = false;
    } catch (e: unknown) {
      formError.value = e instanceof Error ? e.message : "保存注册信息失败";
    } finally {
      saving.value = false;
    }
  }

  function showDetail(service: McpServiceDto) {
    selected.value = service;
    detailDialog.value = true;
  }

  function editSelected() {
    const service = selected.value;
    detailDialog.value = false;
    if (service) openForm(service);
  }

  function askUnregister() {
    detailDialog.value = false;
    confirmUnregister.value = true;
  }

  async function unregister() {
    const service = selected.value;
    if (!service || removing.value) return;
    removing.value = true;
    try {
      await unregisterMcpService(service.id);
      services.value = services.value.filter((s) => s.id !== service.id);
      confirmUnregister.value = false;
      selected.value = null;
    } catch (e: unknown) {
      error.value = e instanceof Error ? e.message : "注销登记失败";
      confirmUnregister.value = false;
    } finally {
      removing.value = false;
    }
  }

  onMounted(load);
  return {
    projects,
    saving,
    formError,
    editing,
    formDialog,
    form,
    fillProjectUrl,
    save,
    selected,
    detailDialog,
    canManage,
    health,
    editSelected,
    askUnregister,
    services,
    loading,
    error,
    search,
    confirmUnregister,
    removing,
    filtered,
    load,
    openForm,
    showDetail,
    unregister,
  };
}
