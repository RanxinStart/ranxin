import { useTimeoutFn } from "@vueuse/core";
import { computed, onMounted, onScopeDispose, ref, watch } from "vue";
import { useRoute } from "vue-router";
import {
  createApiKey,
  getApiKeys,
  getMcpConnectionTargets,
  getOAuthResources,
  getRootApiKey,
  revealApiKey,
  revokeApiKey,
  rotateClientApiKey,
  rotateRootApiKey,
} from "@/api";
import type { ApiKeyDto, IssuedApiKeyDto, RootKeyDto } from "@/types/credentials";

export function useApiKeyManagement(props: { mode: "client" | "service" }) {
  const route = useRoute();
  let pageGeneration = 0;
  watch(() => route.fullPath, clearPopupSecrets, { flush: "sync" });
  onScopeDispose(clearPopupSecrets);

  function clearPopupSecrets() {
    pageGeneration++;
    closeCreate();
    closeReveal();
    closeMcpModal();
    closeRotated();
  }

  /** API Key 列表项 */

  /** 创建 API Key 返回的明文（仅展示一次） */

  const keys = ref<ApiKeyDto[]>([]);

  const loading = ref(false);

  const error = ref("");

  // ── 内部 Root Key ─────────────────────────────────────────────

  const rootKey = ref<RootKeyDto | null>(null);

  const rootLoading = ref(false);

  const rootActionError = ref("");

  const rotateDialogOpen = ref(false);

  const rotating = ref(false);

  const rotatedKey = ref<IssuedApiKeyDto | null>(null);

  const rotatedCopied = ref(false);
  const { start: resetRotatedCopied } = useTimeoutFn(
    () => {
      rotatedCopied.value = false;
    },
    2000,
    { immediate: false },
  );

  // 创建表单
  const showCreate = ref(false);

  const clientName = ref("");

  const creating = ref(false);

  const createdKey = ref<IssuedApiKeyDto | null>(null);

  const createError = ref("");

  const grantResource = ref(""),
    grantTarget = ref(""),
    grantScopes = ref<string[]>([]),
    validDays = ref(30);

  const resources = ref<Array<{ name: string; resource: string; scopes: string[] }>>([]);

  const availableScopes = computed(
    () => resources.value.find((r) => r.resource === grantResource.value)?.scopes ?? [],
  );

  async function loadResources() {
    try {
      resources.value = (await getOAuthResources()).data;
      grantResource.value = resources.value[0]?.resource ?? "";
    } catch (e) {
      error.value = String(e);
    }
  }

  const rotateClientTarget = ref<ApiKeyDto | null>(null);

  async function rotateClient() {
    if (!rotateClientTarget.value) return;
    const owner = pageGeneration;
    creating.value = true;
    try {
      const r = await rotateClientApiKey(rotateClientTarget.value.id);
      if (owner !== pageGeneration) return;
      rotateClientTarget.value = null;
      showCreate.value = true;
      createdKey.value = r.data;
      await loadKeys();
    } catch (e) {
      error.value = String(e);
    } finally {
      creating.value = false;
    }
  }

  loadResources();

  // 吊销确认
  const revokeTarget = ref<ApiKeyDto | null>(null);

  const revoking = ref(false);

  // 复制反馈
  const copied = ref(false);
  const { start: resetCopied } = useTimeoutFn(
    () => {
      copied.value = false;
    },
    2000,
    { immediate: false },
  );

  const MCP_TARGETS = ref<
    Array<{
      value: string;
      label: string;
      desc: string;
      resource: string;
      target: string;
      endpoint: string;
      serverName: string;
      headers: Record<string, string>;
    }>
  >([]);

  const targetError = ref("");

  async function loadTargets() {
    targetError.value = "";
    try {
      const response = await getMcpConnectionTargets();
      MCP_TARGETS.value = response.data.map((target) => ({
        value: target.value,
        label: target.label,
        desc: target.desc,
        endpoint: target.endpoint,
        resource: target.resource,
        target: target.target,
        serverName: target.server_name,
        headers: { "X-API-Key": "", ...(target.target ? { target: target.target } : {}) },
      }));
      if (!MCP_TARGETS.value.some((target) => target.value === selectedMcpTarget.value))
        selectedMcpTarget.value = MCP_TARGETS.value[0]?.value ?? "";
    } catch (e: unknown) {
      targetError.value = e instanceof Error ? e.message : "读取 MCP 接入配置失败";
    }
  }

  /** 示例弹框状态：apiKey 为空串时使用占位符（列表入口拿不到明文） */
  const mcpModal = ref<{
    open: boolean;
    apiKey: string;
    clientName: string;
    keyPrefix: string;
    hasPlainKey: boolean;
  }>({
    open: false,
    apiKey: "",
    clientName: "",
    keyPrefix: "",
    hasPlainKey: false,
  });

  const selectedMcpTarget = ref("");

  const configGrants = ref<
    Array<{ resource: string; target: string; scopes: string[] }> | undefined
  >();

  const availableTargets = computed(() =>
    configGrants.value
      ? MCP_TARGETS.value.filter((t) =>
          configGrants.value?.some((g) => g.resource === t.resource && g.target === t.target),
        )
      : MCP_TARGETS.value,
  );

  /** 当前选中的 MCP 目标元信息 */
  const mcpTargetMeta = computed(
    () =>
      availableTargets.value.find((t) => t.value === selectedMcpTarget.value) ??
      availableTargets.value[0],
  );

  /** 生成 mcpServers JSON（明文可用时直接填入，否则保留占位符） */
  const mcpJson = computed(() => {
    const meta = mcpTargetMeta.value;
    if (!meta) return "";
    const apiKey =
      mcpModal.value.hasPlainKey && mcpModal.value.apiKey
        ? mcpModal.value.apiKey
        : "<你的 API Key>";
    const headers: Record<string, string> = { ...meta.headers, "X-API-Key": apiKey };
    const config = {
      mcpServers: {
        [meta.serverName]: {
          type: "http",
          transport: "streamable",
          url: meta.endpoint,
          headers,
        },
      },
    };
    return JSON.stringify(config, null, 2);
  });

  /** 打开示例弹框：明文可用（创建成功流程）或仅前缀（列表入口） */
  function openMcpModal(opts: {
    apiKey?: string;
    clientName: string;
    keyPrefix?: string;
    grants?: Array<{ resource: string; target: string; scopes: string[] }>;
  }) {
    configGrants.value = opts.grants;
    mcpModal.value.open = true;
    mcpModal.value.apiKey = opts.apiKey ?? "";
    mcpModal.value.clientName = opts.clientName;
    mcpModal.value.keyPrefix = opts.keyPrefix ?? "";
    mcpModal.value.hasPlainKey = Boolean(opts.apiKey);
    selectedMcpTarget.value = availableTargets.value[0]?.value ?? "";
    mcpCopyState.value = "idle";
  }

  function closeMcpModal() {
    mcpModal.value.open = false;
    mcpModal.value.apiKey = "";
    mcpModal.value.hasPlainKey = false;
  }

  // ── 查看 Key（回显）──────────────────────────────────────────

  const revealModal = ref<{
    open: boolean;
    id: number;
    clientName: string;
    keyPrefix: string;
    apiKey: string;
    loading: boolean;
    error: string;
  }>({
    open: false,
    id: 0,
    clientName: "",
    keyPrefix: "",
    apiKey: "",
    loading: false,
    error: "",
  });

  async function openReveal(k: ApiKeyDto) {
    revealModal.value.open = true;
    revealModal.value.id = k.id;
    revealModal.value.clientName = k.client_name;
    revealModal.value.keyPrefix = k.key_prefix;
    revealModal.value.apiKey = "";
    revealModal.value.error = "";
    revealModal.value.loading = true;
    try {
      const data = await revealApiKey(k.id);
      if (revealModal.value.open && revealModal.value.id === k.id)
        revealModal.value.apiKey = data.api_key;
    } catch (e) {
      revealModal.value.error = e instanceof Error ? e.message : "请求失败";
    } finally {
      revealModal.value.loading = false;
    }
  }

  function closeReveal() {
    revealModal.value.open = false;
    revealModal.value.apiKey = "";
  }

  const revealCopied = ref(false);
  const { start: resetRevealCopied } = useTimeoutFn(
    () => {
      revealCopied.value = false;
    },
    2000,
    { immediate: false },
  );

  async function copyRevealKey() {
    if (!revealModal.value.apiKey) return;
    try {
      await navigator.clipboard.writeText(revealModal.value.apiKey);
      revealCopied.value = true;
      resetRevealCopied();
    } catch {
      /* 剪贴板不可用时静默忽略 */
    }
  }

  /** 复制配置反馈：idle | done | failed（失败可见，不静默吞掉剪贴板异常） */
  const mcpCopyState = ref<"idle" | "done" | "failed">("idle");
  const { start: resetMcpCopyState } = useTimeoutFn(
    () => {
      mcpCopyState.value = "idle";
    },
    2000,
    { immediate: false },
  );

  async function copyMcpJson() {
    try {
      await navigator.clipboard.writeText(mcpJson.value);
      mcpCopyState.value = "done";
    } catch (e) {
      console.warn("复制 MCP 配置失败:", e);
      mcpCopyState.value = "failed";
    }
    resetMcpCopyState();
  }

  // ── 既有流程 ──────────────────────────────────────────────────

  async function loadKeys() {
    loading.value = true;
    error.value = "";
    try {
      const res = await getApiKeys();
      keys.value = res.data;
    } catch (e) {
      error.value = e instanceof Error ? e.message : "请求失败";
    } finally {
      loading.value = false;
    }
  }

  function openCreate() {
    showCreate.value = true;
    clientName.value = "";
    createdKey.value = null;
    createError.value = "";
  }

  function closeCreate() {
    showCreate.value = false;
    createdKey.value = null;
  }

  async function submitCreate() {
    const name = clientName.value.trim();
    if (!name || creating.value) return;
    const owner = pageGeneration;
    creating.value = true;
    createError.value = "";
    try {
      if (!grantResource.value || !grantScopes.value.length)
        throw new Error("请选择资源和至少一项权限");
      const res = await createApiKey(
        name,
        [{ resource: grantResource.value, target: grantTarget.value, scopes: grantScopes.value }],
        new Date(Date.now() + validDays.value * 86400000).toISOString(),
      );
      if (owner !== pageGeneration) return;
      createdKey.value = res.data;
      clientName.value = "";
      await loadKeys();
    } catch (e) {
      createError.value = e instanceof Error ? e.message : "请求失败";
    } finally {
      creating.value = false;
    }
  }

  async function copyKey() {
    if (!createdKey.value) return;
    try {
      await navigator.clipboard.writeText(createdKey.value.api_key);
      copied.value = true;
      resetCopied();
    } catch {
      /* 剪贴板不可用时静默忽略 */
    }
  }

  function openRevoke(k: ApiKeyDto) {
    revokeTarget.value = k;
  }

  function closeRevoke() {
    revokeTarget.value = null;
  }

  async function submitRevoke() {
    if (!revokeTarget.value || revoking.value) return;
    revoking.value = true;
    try {
      await revokeApiKey(revokeTarget.value.id);
      closeRevoke();
      await loadKeys();
    } catch (e) {
      error.value = e instanceof Error ? e.message : "请求失败";
    } finally {
      revoking.value = false;
    }
  }

  async function loadRoot() {
    rootLoading.value = true;
    rootActionError.value = "";
    try {
      const res = await getRootApiKey();
      rootKey.value = res.data;
    } catch (e) {
      rootKey.value = null;
      rootActionError.value = e instanceof Error ? e.message : "请求失败";
    } finally {
      rootLoading.value = false;
    }
  }

  function refreshAll() {
    if (props.mode === "service") loadRoot();
    else {
      loadKeys();
      loadTargets();
    }
  }

  async function submitRotate() {
    if (rotating.value) return;
    const owner = pageGeneration;
    rotating.value = true;
    rootActionError.value = "";
    try {
      const res = await rotateRootApiKey();
      if (owner !== pageGeneration) return;
      rotatedKey.value = res.data;
      await loadRoot();
    } catch (e) {
      rootActionError.value = e instanceof Error ? e.message : "请求失败";
    } finally {
      rotating.value = false;
      rotateDialogOpen.value = false;
    }
  }

  async function copyRotatedKey() {
    if (!rotatedKey.value) return;
    try {
      await navigator.clipboard.writeText(rotatedKey.value.api_key);
      rotatedCopied.value = true;
      resetRotatedCopied();
    } catch {
      /* 剪贴板不可用时静默忽略 */
    }
  }

  function closeRotated() {
    rotatedKey.value = null;
    rotatedCopied.value = false;
  }

  onMounted(refreshAll);
  return {
    keys,
    loading,
    clientName,
    rotateClientTarget,
    openMcpModal,
    openReveal,
    openRevoke,
    rootKey,
    rootLoading,
    rootActionError,
    rotateDialogOpen,
    showCreate,
    creating,
    createdKey,
    createError,
    grantResource,
    grantTarget,
    grantScopes,
    validDays,
    resources,
    availableScopes,
    rotateClient,
    copied,
    closeCreate,
    submitCreate,
    copyKey,
    error,
    revealModal,
    closeReveal,
    revealCopied,
    copyRevealKey,
    MCP_TARGETS,
    targetError,
    mcpModal,
    selectedMcpTarget,
    availableTargets,
    mcpTargetMeta,
    mcpJson,
    closeMcpModal,
    mcpCopyState,
    copyMcpJson,
    revokeTarget,
    revoking,
    closeRevoke,
    submitRevoke,
    rotating,
    rotatedKey,
    rotatedCopied,
    submitRotate,
    copyRotatedKey,
    closeRotated,
    openCreate,
    refreshAll,
  };
}
