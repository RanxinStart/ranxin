<script setup lang="ts">
import type { AutomationScript, AutomationTarget } from "@shared/automation";
import AutomationAction from "@/components/automation/AutomationAction.vue";

defineProps<{ targets: readonly AutomationTarget[]; scripts: readonly AutomationScript[] }>();
</script>
<template>
  <section class="overflow-auto p-4 text-sm" aria-label="SSH 连接">
    <p class="mb-4 text-xs text-ink-soft">
      使用本机 SSH 配置或密钥代理。登记连接不会发起远程会话。
    </p>
    <p v-if="!targets.length" class="py-8 text-center text-ink-soft">
      暂无 SSH 连接。复制登记指令给 AI 即可添加。
    </p>
    <ul class="divide-y divide-line">
      <li v-for="target in targets" :key="target.id" class="flex flex-wrap items-center gap-3 py-3">
        <div class="min-w-0 flex-1">
          <h3 class="break-all font-medium">{{ target.name }}</h3>
          <p class="mt-1 break-all text-xs text-ink-soft">
            {{ target.host }} · 端口 {{ target.port }} ·
            {{ scripts.filter((s) => s.targetId === target.id).length }} 个脚本
          </p>
        </div>
        <AutomationAction action="automation-target-update" label="修改连接" :item="target" />
        <AutomationAction action="automation-target-delete" label="移除连接" :item="target" />
      </li>
    </ul>
  </section>
</template>
