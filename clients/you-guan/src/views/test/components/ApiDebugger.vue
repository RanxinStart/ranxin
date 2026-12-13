<script setup lang="ts">
import { invoke } from "@tauri-apps/api/core";

type ParamDef = {
  key: string;
  label: string;
  type: "string" | "string[]";
  default: string;
};

type CommandDef = {
  name: string;
  desc: string;
  params: ParamDef[];
  /** invoke 命令名 */
  command: string;
};

const commands: CommandDef[] = [
  {
    name: "fs_check_writable",
    desc: "检查路径是否可写（返回 boolean）",
    command: "fs_check_writable",
    params: [{ key: "path", label: "路径", type: "string", default: "" }],
  },
  {
    name: "seek_game_exe_list",
    desc: "扫描目录下的游戏 exe（返回 string[]）",
    command: "seek_game_exe_list",
    params: [{ key: "path", label: "目录", type: "string", default: "" }],
  },
  {
    name: "fs_image_to_base64",
    desc: "图片转 base64（返回 string）",
    command: "fs_image_to_base64",
    params: [{ key: "path", label: "图片路径", type: "string", default: "" }],
  },
  {
    name: "fs_add_permission",
    desc: "授权访问路径（无返回）",
    command: "fs_add_permission",
    params: [{ key: "path", label: "路径", type: "string", default: "" }],
  },
  {
    name: "fs_start_program_with_locale",
    desc: "以日文 locale 启动程序（无返回）",
    command: "fs_start_program_with_locale",
    params: [
      { key: "path", label: "exe 路径", type: "string", default: "" },
      { key: "args", label: "参数（逗号分隔）", type: "string[]", default: "" },
      { key: "localeId", label: "locale ID（16进制）", type: "string", default: "0x0411" },
    ],
  },
];

const selectedIdx = ref(0);
const paramValues = ref<Record<string, string>>({});
const result = ref<string>("（暂无结果）");
const running = ref(false);
const elapsed = ref(0);

const currentCommand = computed(() => commands[selectedIdx.value]);

// 切换命令时重置参数
watch(
  selectedIdx,
  () => {
    paramValues.value = {};
    for (const p of currentCommand.value.params) {
      paramValues.value[p.key] = p.default;
    }
    result.value = "（暂无结果）";
  },
  { immediate: true },
);

function buildArgs(): Record<string, any> {
  const args: Record<string, any> = {};
  for (const p of currentCommand.value.params) {
    const v = paramValues.value[p.key];
    if (p.type === "string[]") {
      args[p.key] = v
        ? v
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    } else if (p.key === "localeId") {
      // 支持 0x0411 或 1041
      args[p.key] = v.startsWith("0x") ? parseInt(v, 16) : parseInt(v, 10);
    } else {
      args[p.key] = v;
    }
  }
  return args;
}

async function runCommand() {
  if (running.value) return;
  running.value = true;
  const start = performance.now();
  try {
    const args = buildArgs();
    const ret = await invoke(currentCommand.value.command, args);
    elapsed.value = Math.round(performance.now() - start);
    if (ret instanceof Uint8Array) {
      result.value = `[Uint8Array] 长度=${ret.length}\n前 32 字节: ${Array.from(ret.slice(0, 32)).join(", ")}`;
    } else if (typeof ret === "string") {
      // 图片 base64 太长截断
      result.value = ret.length > 500 ? `${ret.slice(0, 500)}\n…（共 ${ret.length} 字符）` : ret;
    } else {
      result.value = JSON.stringify(ret, null, 2);
    }
  } catch (e: any) {
    elapsed.value = Math.round(performance.now() - start);
    result.value = `❌ 错误: ${e?.message ?? e}`;
  } finally {
    running.value = false;
  }
}

function formatResult(v: string): string {
  return v;
}

// 复用样式
const tailwindStyle = {
  label: 'block text-xs text-[var(--color-text-2)] mb-1',
  input: 'w-full px-3 py-2 text-sm bg-[var(--color-bg-input-dark)] border border-[var(--color-border-purple-2)] rounded-md text-[var(--text-color)] outline-none focus:border-[var(--color-border-pink)] transition-colors',
  runBtn: 'px-4 py-2 rounded-md text-sm font-medium bg-gradient-to-r from-[var(--color-primary-deep)] to-[var(--color-secondary-deep)] text-white cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed hover:shadow-[0_0_12px_var(--color-shadow-pink)] transition-all',
  resultBox: 'mt-4 p-4 rounded-md bg-[var(--color-bg-deep)] border border-[var(--color-border-purple-2)] text-xs text-[var(--text-color-1)] whitespace-pre-wrap break-all min-h-[100px] max-h-[400px] overflow-y-auto font-mono',
} as const;
</script>

<template>
  <div class="space-y-4">
    <p class="text-xs text-[var(--color-text-3)]">
      直接调用 Tauri 后端命令，验证参数与返回值。所有命令均为 async + spawn_blocking 实现。
    </p>

    <!-- 命令选择 -->
    <div>
      <label :class="tailwindStyle.label">选择命令</label>
      <select
        v-model="selectedIdx"
        :class="tailwindStyle.input"
        class="cursor-pointer"
      >
        <option v-for="(cmd, i) in commands" :key="cmd.name" :value="i">
          {{ cmd.name }} — {{ cmd.desc }}
        </option>
      </select>
    </div>

    <!-- 参数输入 -->
    <div class="space-y-3">
      <div v-for="p in currentCommand.params" :key="p.key">
        <label :class="tailwindStyle.label">
          {{ p.label }}
          <span class="text-[var(--color-text-3)]">({{ p.type }})</span>
        </label>
        <input
          v-model="paramValues[p.key]"
          :placeholder="p.default || '请输入'"
          :class="tailwindStyle.input"
        />
      </div>
    </div>

    <!-- 执行按钮 -->
    <div class="flex items-center gap-3">
      <button
        :class="tailwindStyle.runBtn"
        :disabled="running"
        @click="runCommand"
      >
        {{ running ? "执行中…" : "执行命令" }}
      </button>
      <span v-if="!running && result !== '（暂无结果）'" class="text-xs text-[var(--color-text-2)]">
        耗时 {{ elapsed }}ms
      </span>
    </div>

    <!-- 结果展示 -->
    <div :class="tailwindStyle.resultBox">{{ formatResult(result) }}</div>
  </div>
</template>
