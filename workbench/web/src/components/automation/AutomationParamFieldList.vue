<script setup lang="ts">
import { type AutomationParam, MAX_VALUE_CHARS } from "@shared/automation";

defineProps<{
  params: readonly AutomationParam[];
  disabled: boolean;
  savedSecrets: readonly string[];
}>();
const values = defineModel<Record<string, string>>({ required: true });
</script>

<template>
  <section v-if="params.length" class="space-y-3 border-t border-line pt-3 text-xs">
    <h3 class="font-medium text-ink">运行参数 · {{ params.length }}</h3>
    <label v-for="param in params" :key="param.name" class="block space-y-1">
      <span class="break-all">
        {{ param.label || param.name }}<span v-if="param.required" class="text-ochre"> *</span>
      </span>
      <select
        v-if="!param.secret && param.options.length"
        v-model="values[param.name]"
        class="field min-h-8 w-full text-xs"
        :disabled="disabled"
      >
        <option value="">请选择</option>
        <option v-for="option in param.options" :key="option" :value="option">{{ option }}</option>
      </select>
      <input
        v-else
        v-model="values[param.name]"
        class="field min-h-8 w-full text-xs"
        :type="param.secret ? 'password' : 'text'"
        :autocomplete="param.secret ? 'new-password' : 'off'"
        :maxlength="MAX_VALUE_CHARS"
        :disabled="disabled"
        :spellcheck="false"
        :placeholder="
          param.secret
            ? savedSecrets.includes(param.name)
              ? '已保存 · 留空沿用，输入替换'
              : '请输入敏感参数'
            : '请输入'
        "
      >
    </label>
    <p v-if="params.some((param) => param.secret)" class="text-ink-soft">
      敏感参数只交给本机服务；已保存的值加密存于 SQLite，不回传界面或进入运行历史。
    </p>
  </section>
</template>
