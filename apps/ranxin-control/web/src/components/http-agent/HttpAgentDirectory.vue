<script setup lang="ts">
import { computed, ref } from "vue";
import AppBadge from "@/components/base/AppBadge.vue";
import type { HttpAgentServiceDto } from "@/types/http-agent";

const props = defineProps<{ services: HttpAgentServiceDto[] }>();
const query = ref("");
const serviceId = ref("");
const access = ref("");
const selected = ref("");
const accessLabels = { read: "读取", write: "需要写权限", unknown: "查看 OpenAPI" };

const operations = computed(() => {
  const keyword = query.value.trim().toLowerCase();
  return props.services
    .filter((service) => !serviceId.value || service.id === serviceId.value)
    .flatMap((service) =>
      service.operations.map((operation) => ({
        service,
        operation,
        key: `${service.id}:${operation.id}`,
      })),
    )
    .filter(({ operation }) => {
      const matchesAccess = !access.value || access.value === operation.access;
      const searchable = [operation.id, operation.summary, operation.description, operation.path];
      return matchesAccess && searchable.some((value) => value.toLowerCase().includes(keyword));
    });
});
const detail = computed(() => operations.value.find(({ key }) => key === selected.value));

function resolveSchema(value: unknown, schemas: HttpAgentServiceDto["schemas"]): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const reference = (value as Record<string, unknown>).$ref;
  const prefix = "#/components/schemas/";
  if (typeof reference === "string" && reference.startsWith(prefix)) {
    return schemas?.[reference.slice(prefix.length)] ?? value;
  }
  return value;
}

function formatRequest(request: unknown, schemas: HttpAgentServiceDto["schemas"]) {
  if (!request || typeof request !== "object") return "";
  const body = request as { content?: Record<string, { schema?: unknown }> };
  const media = Object.entries(body.content ?? {});
  if (!media.length) return JSON.stringify(request, null, 2);
  return JSON.stringify(
    Object.fromEntries(media.map(([type, item]) => [type, resolveSchema(item.schema, schemas)])),
    null,
    2,
  );
}
</script>

<template>
  <section>
    <div class="mb-4 flex flex-wrap items-end gap-3">
      <label class="grid min-w-48 flex-1 gap-1 text-xs text-rx-muted">
        搜索能力
        <input
          v-model="query"
          class="rounded-lg border border-rx-border bg-rx-panel px-3 py-2 text-sm text-rx-text"
          placeholder="按名称、描述或路径搜索"
        >
      </label>
      <label class="grid gap-1 text-xs text-rx-muted">
        服务
        <select
          v-model="serviceId"
          class="rounded-lg border border-rx-border bg-rx-panel px-3 py-2 text-sm text-rx-text"
        >
          <option value="">全部服务</option>
          <option v-for="service in services" :key="service.id" :value="service.id">
            {{ service.name }}
          </option>
        </select>
      </label>
      <label class="grid gap-1 text-xs text-rx-muted">
        权限
        <select
          v-model="access"
          class="rounded-lg border border-rx-border bg-rx-panel px-3 py-2 text-sm text-rx-text"
        >
          <option value="">全部权限</option>
          <option value="read">读取</option>
          <option value="write">需要写权限</option>
          <option value="unknown">查看 OpenAPI</option>
        </select>
      </label>
    </div>
    <div class="grid gap-4 lg:grid-cols-2">
      <div class="overflow-x-auto rounded-xl border border-rx-border bg-rx-panel">
        <p class="border-b border-rx-border px-4 py-3 text-xs text-rx-muted">
          {{ operations.length }} 项 HTTP 能力
        </p>
        <p v-if="operations.length === 0" class="p-4 text-sm text-rx-muted">没有匹配的能力。</p>
        <ul v-else>
          <li
            v-for="row in operations"
            :key="row.key"
            class="border-b border-rx-border last:border-0"
          >
            <button
              type="button"
              class="flex w-full items-start justify-between gap-2 px-4 py-3 text-left hover:bg-rx-panel-elevated"
              :class="{ 'bg-rx-primary-muted': selected === row.key }"
              :aria-pressed="selected === row.key"
              @click="selected = row.key"
            >
              <span class="min-w-0">
                <span class="block text-sm font-medium">{{ row.operation.summary }}</span>
                <code class="block break-all text-xs text-rx-muted"
                  >{{ row.service.name }}
                  · {{ row.operation.id }}</code
                >
              </span>
              <AppBadge class="whitespace-nowrap">{{
                accessLabels[row.operation.access]
              }}</AppBadge>
            </button>
          </li>
        </ul>
      </div>
      <div class="min-w-0 rounded-xl border border-rx-border bg-rx-panel p-4">
        <template v-if="detail">
          <h3 class="font-semibold">{{ detail.operation.summary }}</h3>
          <p v-if="detail.service.error" class="mt-2 text-xs text-rx-warning">
            当前显示上次同步成功的接口描述。
          </p>
          <code class="mt-2 block break-all text-xs text-rx-primary"
            >POST {{ detail.operation.path }}</code
          >
          <p
            v-if="detail.operation.description"
            class="mt-3 whitespace-pre-wrap text-sm text-rx-muted"
          >
            {{ detail.operation.description }}
          </p>
          <p class="mt-4 text-xs text-rx-muted">通过 ranxin-skill 调用</p>
          <code class="mt-1 block break-all text-xs"
            >agent-call.sh --service {{ detail.service.id }} {{ detail.operation.id }}</code
          >
          <template v-if="detail.operation.request_body">
            <h4 class="mt-4 text-sm font-semibold">请求体</h4>
            <pre
              class="mt-2 max-h-72 overflow-auto rounded-lg bg-rx-bg p-3 text-xs"
              v-text="formatRequest(detail.operation.request_body, detail.service.schemas)"
            ></pre>
          </template>
          <template v-if="detail.operation.parameters">
            <h4 class="mt-4 text-sm font-semibold">路径和查询参数</h4>
            <pre
              class="mt-2 max-h-72 overflow-auto rounded-lg bg-rx-bg p-3 text-xs"
            >{{ JSON.stringify(detail.operation.parameters, null, 2) }}</pre>
          </template>
          <details v-if="detail.operation.responses" class="mt-4">
            <summary class="cursor-pointer text-sm font-semibold">响应与状态码</summary>
            <pre
              class="mt-2 max-h-72 overflow-auto rounded-lg bg-rx-bg p-3 text-xs"
            >{{ JSON.stringify(detail.operation.responses, null, 2) }}</pre>
          </details>
        </template>
        <p v-else class="text-sm text-rx-muted">选择一项能力查看参数和响应。</p>
      </div>
    </div>
  </section>
</template>
