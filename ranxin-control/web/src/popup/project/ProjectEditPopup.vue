<script setup lang="ts">
import { Save, X } from "lucide-vue-next";
import { ref, watch } from "vue";
import { getProject, updateProject } from "@/api";
import AppButton from "@/components/base/AppButton.vue";
import AppIconButton from "@/components/base/AppIconButton.vue";
import AppNotice from "@/components/base/AppNotice.vue";
import ProjectFormFields from "@/components/project/ProjectFormFields.vue";
import PopupFrame from "@/popup/base/PopupFrame.vue";
import type { ProjectFormState, ProjectWriteRequestDto } from "@/types/project";

const props = defineProps<{ projectId: number | null }>();
const emit = defineEmits<{ saved: [] }>();
const open = defineModel<boolean>({ required: true });

const form = ref<ProjectFormState>({
  name: "",
  display_name: "",
  domain: "",
  extra_domains: "",
  entry_service: "",
  entry_port: 80,
  health_path: "/api/health",
  dependencies: "",
  compose_file_path: "",
  description: "",
});
const status = ref("");
const loading = ref(false);
const saving = ref(false);
const error = ref("");

watch(open, async (isOpen) => {
  const id = props.projectId;
  if (!isOpen || !id) return;
  loading.value = true;
  error.value = "";
  try {
    const res = await getProject(id);
    const { status: currentStatus, ...rest } = res.data;
    status.value = currentStatus ?? "registered";
    form.value = {
      ...rest,
      extra_domains: Array.isArray(rest.extra_domains) ? rest.extra_domains.join("\n") : "",
      dependencies: Array.isArray(rest.dependencies) ? rest.dependencies.join("\n") : "",
    };
  } catch (e) {
    error.value = e instanceof Error ? e.message : "请求失败";
  } finally {
    loading.value = false;
  }
});

async function submit() {
  const id = props.projectId;
  if (!id || saving.value) return;
  saving.value = true;
  error.value = "";
  try {
    const payload: ProjectWriteRequestDto = {
      ...form.value,
      extra_domains: form.value.extra_domains
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
      dependencies: form.value.dependencies
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
      entry_port: Number(form.value.entry_port),
      status: status.value,
    };
    await updateProject(id, payload);
    emit("saved");
    open.value = false;
  } catch (e) {
    error.value = e instanceof Error ? e.message : "请求失败";
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <PopupFrame
    v-model="open"
    title="编辑项目"
    content-class="w-[min(760px,calc(100vw-32px))] max-h-[calc(100dvh-40px)] rounded-xl border border-rx-border bg-rx-panel p-0 text-rx-text shadow-panel"
    :busy="saving"
    ><form class="flex min-h-0 flex-col" @submit.prevent="submit">
      <header
        class="flex shrink-0 items-start justify-between gap-4 border-b border-rx-border px-[18px] py-4 md:p-6"
      >
        <div>
          <p class="mb-3 text-[10px] font-semibold uppercase tracking-[2px] text-rx-primary">
            PROJECT
          </p>
          <h3 class="text-[19px] font-semibold">编辑项目</h3>
        </div>
        <AppIconButton label="关闭项目编辑" :disabled="saving" @click="open = false">
          <X :size="18" />
        </AppIconButton>
      </header>
      <div class="min-h-0 flex-auto space-y-4 overflow-y-auto px-[18px] py-5 md:p-6">
        <p v-if="loading" class="text-xs text-rx-muted">正在读取项目信息…</p>
        <ProjectFormFields v-model="form" :status="status" />
        <AppNotice v-if="error" role="alert">{{ error }}</AppNotice>
      </div>
      <footer
        class="flex shrink-0 justify-end gap-2.5 border-t border-rx-border px-[18px] py-3.5 md:px-6 md:py-4"
      >
        <AppButton :disabled="saving" @click="open = false">取消</AppButton
        ><AppButton type="submit" variant="primary" :disabled="saving || loading">
          <Save :size="15" />
          {{ saving ? "保存中…" : "保存修改" }}
        </AppButton>
      </footer>
    </form></PopupFrame
  >
</template>
