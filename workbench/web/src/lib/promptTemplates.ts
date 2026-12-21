import { DESKTOP_ORIGIN } from "@shared/ports";
import {
  type BuiltinPromptId,
  emptyPrompts,
  type PromptState,
  type PromptStore,
  renderBuiltin,
  validPromptStore,
} from "@shared/prompt-templates";
import { ref } from "vue";
import { client, errorMessage } from "@/api";

const state = ref<PromptState | null>(null);
const busy = ref(false);
const failure = ref("");
const headers = { "x-ranxin-preferences": "1" };
export const promptState = state;
export const promptBusy = busy;
export const promptFailure = failure;

export function isPromptDesktop() {
  return (
    typeof window !== "undefined" &&
    window.top === window &&
    location.origin === DESKTOP_ORIGIN &&
    !!(window as Window & { __TAURI__?: unknown }).__TAURI__
  );
}

function accept(value: PromptState) {
  if (typeof value?.revision !== "string" || !validPromptStore(value.store))
    throw Error("提示词接口返回异常");
  state.value = value;
}

export async function loadPrompts() {
  if (!isPromptDesktop() || busy.value) return;
  busy.value = true;
  failure.value = "";
  try {
    accept((await client.get<PromptState>("/desktop/prompts", { headers, timeout: 2500 })).data);
  } catch (error) {
    failure.value = errorMessage(error);
  } finally {
    busy.value = false;
  }
}

export async function savePrompts(store: PromptStore) {
  if (!state.value || busy.value || !isPromptDesktop()) return false;
  busy.value = true;
  failure.value = "";
  try {
    accept(
      (
        await client.put<PromptState>(
          "/desktop/prompts",
          { revision: state.value.revision, store },
          { headers, timeout: 5000 },
        )
      ).data,
    );
    return true;
  } catch (error) {
    failure.value = errorMessage(error);
    return false;
  } finally {
    busy.value = false;
  }
}

export function renderPrompt(id: BuiltinPromptId, variables: Record<string, string> = {}) {
  return renderBuiltin(id, state.value?.store ?? emptyPrompts(), variables);
}
