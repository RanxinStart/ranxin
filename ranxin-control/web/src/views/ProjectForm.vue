<script setup lang="ts">
import { ArrowLeft, Save } from "lucide-vue-next";
import { onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { createProject, getProject, updateProject } from "@/api";
import PageHeading from "@/components/base/PageHeading.vue";
import ProjectFormFields from "@/components/project/ProjectFormFields.vue";
import type { ProjectWriteRequestDto } from "@/types/project";

const router = useRouter();
const route = useRoute();
const projectId = route.params.id ? Number(route.params.id) : null;
const isEdit = !!projectId;

const form = ref({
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
const currentStatus = ref("registered");

const saving = ref(false);
const error = ref("");

async function loadProject() {
  if (!projectId) return;
  try {
    const res = await getProject(projectId);
    const { status, ...rest } = res.data;
    currentStatus.value = status ?? "registered";
    form.value = {
      ...rest,
      extra_domains: Array.isArray(rest.extra_domains) ? rest.extra_domains.join("\n") : "",
      dependencies: Array.isArray(rest.dependencies) ? rest.dependencies.join("\n") : "",
    };
  } catch (e) {
    error.value = e instanceof Error ? e.message : "请求失败";
  }
}

async function submit() {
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
    };

    if (projectId) {
      payload.status = currentStatus.value;
      await updateProject(projectId, payload);
    } else {
      await createProject(payload);
    }
    router.push("/projects");
  } catch (e) {
    error.value = e instanceof Error ? e.message : "请求失败";
  } finally {
    saving.value = false;
  }
}

onMounted(loadProject);
</script>

<template>
  <div>
    <div class="flex items-center gap-4 mb-6">
      <button
        type="button"
        class="p-2 rounded-lg hover:bg-rx-panel-elevated"
        @click="router.back()"
      >
        <ArrowLeft class="w-5 h-5" />
      </button>
      <PageHeading />
    </div>

    <div
      v-if="error"
      class="mb-4 p-4 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20"
    >
      {{ error }}
    </div>

    <form
      class="max-w-3xl bg-rx-panel border border-rx-border rounded-xl p-6 space-y-5"
      @submit.prevent="submit"
    >
      <ProjectFormFields v-model="form" :status="isEdit ? currentStatus : undefined" />

      <div class="flex justify-end gap-3 pt-2">
        <button
          type="button"
          class="px-4 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
          @click="router.back()"
        >
          取消
        </button>
        <button
          type="submit"
          class="flex items-center gap-2 px-4 py-2 bg-rx-primary text-rx-on-primary hover:bg-rx-primary-hover rounded-lg transition-colors"
          :disabled="saving"
        >
          <Save class="w-4 h-4" />
          {{ saving ? "保存中..." : "保存" }}
        </button>
      </div>
    </form>
  </div>
</template>
