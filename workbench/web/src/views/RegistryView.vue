<script setup lang="ts">
import { FolderInput, Plus, Save, Search } from "@lucide/vue";
import type { Action, Entry, Registry } from "@shared/registry";
import { computed, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import { errorMessage } from "@/api";
import { loadRegistry, saveRegistry } from "@/apiRegistry";

const route = useRoute();
const states = { active: "维护中", paused: "已暂停", archived: "已归档" };
const groups = {
  projects: "独立项目",
  experiments: "实验项目",
  packages: "开发包",
  clients: "客户端",
};
const headings = { create: "新建项目", register: "登记已有目录", edit: "项目资料" };
const catalog = ref<Registry>(),
  mode = ref<Action>("edit"),
  query = ref(""),
  filter = ref(route.query.filter === "todos" ? "todos" : ""),
  group = ref<keyof typeof groups>("projects");
const busy = ref(false),
  error = ref(""),
  notice = ref(""),
  draft = ref<Entry>(),
  todo = ref(""),
  initial = ref("");
const pending = computed(
  () =>
    catalog.value?.entries.reduce((n, e) => (e.state === "archived" ? n : n + e.todos.length), 0) ??
    0,
);
const visible = computed(
  () =>
    catalog.value?.entries.filter(
      (e) =>
        (!filter.value ||
          (filter.value === "todos"
            ? e.todos.length > 0 && e.state !== "archived"
            : e.state === filter.value)) &&
        [e.name, e.dir, e.category, ...e.todos]
          .join(" ")
          .toLowerCase()
          .includes(query.value.trim().toLowerCase()),
    ) ?? [],
);
const dirty = computed(
  () =>
    Boolean(draft.value) && (initial.value !== JSON.stringify(draft.value) || !!todo.value.trim()),
);
const locked = computed(() => busy.value || dirty.value);
const current = computed(() => catalog.value?.entries.find((e) => e.dir === draft.value?.dir));
function reset(action: Action, item?: Entry) {
  mode.value = action;
  error.value = "";
  notice.value = "";
  todo.value = "";
  group.value = "projects";
  draft.value = item
    ? { ...item, todos: [...item.todos] }
    : {
        dir: action === "register" ? (catalog.value?.candidates[0] ?? "") : "",
        category: groups[group.value],
        name: "",
        priority: 1,
        state: "active",
        domain: "",
        deployable: false,
        description: "",
        todos: [],
      };
  if (action === "register") chooseCandidate();
  initial.value = JSON.stringify(draft.value);
}
function chooseCandidate() {
  const value = draft.value;
  if (!value) return;
  const [folder, name] = value.dir.split("/");
  value.category = groups[folder as keyof typeof groups] ?? "工程";
  value.name = name ?? "";
}
function chooseGroup() {
  if (draft.value) draft.value.category = groups[group.value];
}
function open(dir?: string) {
  const entries = catalog.value?.entries ?? [];
  const entry = entries.find((e) => e.dir === dir) ?? entries[0];
  reset(entry ? "edit" : "create", entry);
}
async function load() {
  busy.value = true;
  error.value = "";
  try {
    catalog.value = await loadRegistry();
    open(draft.value?.dir ?? String(route.query.project ?? visible.value[0]?.dir ?? ""));
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
function addTodo() {
  if (!draft.value || !todo.value.trim() || draft.value.todos.length >= 40) return;
  draft.value.todos.push(todo.value.trim());
  todo.value = "";
}
async function save() {
  if (!catalog.value || !draft.value || busy.value) return;
  addTodo();
  if (todo.value.trim()) {
    error.value = "最多保留 40 条待办";
    return;
  }
  busy.value = true;
  error.value = "";
  notice.value = "";
  const value = draft.value;
  const dir = mode.value === "create" ? group.value + "/" + value.dir : value.dir;
  try {
    catalog.value = await saveRegistry(mode.value, { ...value, dir }, catalog.value.revision);
    open(dir);
    filter.value = "";
    query.value = "";
    notice.value = dir + " 已保存";
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
onMounted(load);
</script>
<template>
  <div class="h-full overflow-auto">
    <div class="mx-auto max-w-[1500px] p-8">
      <header class="mb-7 flex items-center gap-4">
        <div class="mr-auto">
          <h1 class="text-3xl font-semibold">项目管理</h1>
          <p class="mt-2 text-sm text-ink-soft" v-if="catalog">
            {{ catalog.entries.length }} 个项目　{{ pending }} 项待办　{{
              catalog.candidates.length
            }} 个目录待登记
          </p>
        </div>
        <button
          type="button"
          class="btn-quiet"
          :disabled="locked || !catalog"
          @click="reset('register')"
        >
          <FolderInput :size="16" />登记已有目录
        </button>
        <button type="button" class="btn" :disabled="locked || !catalog" @click="reset('create')">
          <Plus :size="16" />新建项目
        </button>
      </header>
      <p v-if="error" class="mb-4 text-ochre" role="alert">
        {{ error }}
        <button type="button" class="btn-quiet" :disabled="busy" @click="load">
          放弃草稿并重新载入
        </button>
      </p>
      <p v-if="!catalog && busy" role="status">正在读取 projects.json…</p>
      <div
        v-if="catalog"
        class="grid grid-cols-[minmax(310px,0.85fr)_minmax(460px,1.4fr)] items-start gap-6"
      >
        <aside class="panel sticky top-5 flex max-h-[calc(100dvh-11rem)] flex-col overflow-hidden">
          <div class="flex items-center gap-2 border-b border-line p-4">
            <Search class="shrink-0 text-ink-soft" :size="16" />
            <input
              v-model="query"
              type="search"
              aria-label="筛选项目"
              placeholder="项目、路径或待办"
              class="min-w-0 flex-1 text-sm outline-none"
            >
            <select v-model="filter" aria-label="管理筛选" class="rounded-md bg-paper p-2 text-sm">
              <option value="">全部</option>
              <option v-for="(label, key) in states" :key="key" :value="key">{{ label }}</option>
              <option value="todos">有待办</option>
            </select>
          </div>
          <p v-if="dirty" class="border-b border-line px-4 py-2 text-xs text-ochre">
            请先保存或取消当前更改，再切换项目。
          </p>
          <div class="overflow-auto">
            <button
              v-for="item in visible"
              :key="item.dir"
              type="button"
              :disabled="locked"
              :aria-pressed="mode === 'edit' && draft?.dir === item.dir"
              class="block w-full border-b border-line px-5 py-4 text-left hover:bg-paper disabled:cursor-default"
              :class="mode === 'edit' && draft?.dir === item.dir ? 'bg-accent-soft' : ''"
              @click="reset('edit', item)"
            >
              <span class="flex items-center gap-2"
                ><span class="truncate font-medium">{{ item.name }}</span
                ><span v-if="item.todos.length" class="text-xs text-ochre"
                  >{{ item.todos.length }}
                  待办</span
                ><small class="ml-auto shrink-0 text-ink-soft"
                  >{{ states[item.state] }}
                  · P{{ item.priority }}</small
                ></span
              >
              <code class="text-xs text-ink-soft">{{ item.dir }}</code>
            </button>
            <p v-if="!visible.length" class="p-8 text-center text-ink-soft">没有匹配项目</p>
          </div>
        </aside>
        <form v-if="draft" class="panel space-y-5 p-6 text-sm" @submit.prevent="save">
          <div class="flex items-center gap-4">
            <h2 class="mr-auto text-xl font-semibold">{{ headings[mode] }}</h2>
            <template v-if="mode === 'edit'">
              <RouterLink
                v-for="(label, path) in { map: '地图', git: '变更', jobs: '任务' }"
                :key="path"
                class="text-accent hover:underline"
                :to="{ path: '/' + path, query: { project: draft.dir } }"
                >{{ label }}
                ↗</RouterLink
              >
            </template>
          </div>
          <div v-if="mode === 'create'">
            <div class="flex items-center gap-2">
              <select
                v-model="group"
                aria-label="根目录"
                class="rounded-lg border border-line bg-surface p-2"
                @change="chooseGroup"
              >
                <option v-for="(_, key) in groups" :key="key" :value="key">{{ key }} /</option>
              </select>
              <input
                v-model.trim="draft.dir"
                class="field"
                aria-label="目录名"
                required
                maxlength="64"
                placeholder="小写英文、数字、下划线或短横线"
              >
            </div>
            <p class="mt-2 text-xs text-ink-soft">
              创建目录和 README.md，共用根 Git。不会安装依赖或生成框架代码。
            </p>
          </div>
          <div v-else-if="mode === 'register'">
            <select
              v-if="catalog.candidates.length"
              v-model="draft.dir"
              class="field"
              aria-label="待登记目录"
              @change="chooseCandidate"
            >
              <option v-for="c in catalog.candidates" :key="c">{{ c }}</option>
            </select>
            <p v-else class="text-ochre">没有可登记的目录。</p>
            <p class="mt-2 text-xs text-ink-soft">
              仅识别 projects、experiments、packages 和 clients
              下的本地目录。登记不复制文件，不执行项目脚本。
            </p>
          </div>
          <code v-else class="block text-ink-soft">{{ draft.dir }}</code>
          <fieldset :disabled="busy || !draft.dir" class="space-y-4">
            <div class="grid grid-cols-2 gap-4">
              <label
                >项目名称<input
                  v-model="draft.name"
                  required
                  maxlength="80"
                  class="field mt-1"
                ></label
              >
              <label
                >分类<input
                  v-model="draft.category"
                  required
                  maxlength="30"
                  class="field mt-1"
                ></label
              >
              <label
                >优先级<select v-model="draft.priority" class="field mt-1">
                  <option v-for="level in [0, 1, 2]" :key="level" :value="level">
                    P{{ level }}
                  </option>
                </select></label
              >
              <label
                >状态<select v-model="draft.state" class="field mt-1">
                  <option v-for="(label, key) in states" :key="key" :value="key">
                    {{ label }}
                  </option>
                </select></label
              >
            </div>
            <p v-if="draft.state === 'archived'" class="text-xs text-ochre">
              归档后从常规列表和工程任务中隐藏。保留源文件，改回「维护中」即可恢复。
            </p>
            <label class="block"
              >项目介绍<textarea
                v-model="draft.description"
                class="field mt-1"
                rows="2"
                maxlength="1000"
                placeholder="填写项目用途和维护说明"
              /></label
            >
            <div class="flex items-center gap-4">
              <label class="flex-1"
                >主域名<input
                  v-model.trim="draft.domain"
                  class="field mt-1"
                  maxlength="253"
                  placeholder="可选，例如 tools.ranxin.cc"
                ></label
              >
              <label class="flex items-center gap-2 pt-4"
                ><input type="checkbox" v-model="draft.deployable">支持部署</label
              >
            </div>
            <p class="text-xs text-ink-soft">
              部署标记只用于登记，不会触发部署。资料会写入 Git 管理的 projects.json，请勿填写凭证。
            </p>
            <div class="border-t border-line pt-4">
              <label class="font-medium" for="registry-task">待办 · {{ draft.todos.length }}</label>
              <div class="mt-2 flex gap-2">
                <input
                  v-model="todo"
                  id="registry-task"
                  class="field"
                  placeholder="输入待办后按 Enter"
                  maxlength="150"
                  @keydown.enter.prevent="addTodo"
                ><button
                  type="button"
                  class="btn-quiet shrink-0"
                  :disabled="!todo.trim()"
                  @click="addTodo"
                >
                  添加
                </button>
              </div>
              <div
                v-for="(task, i) in draft.todos"
                :key="task + '-' + i"
                class="flex gap-3 border-b border-line py-2"
              >
                <span class="mr-auto break-all">{{ task }}</span
                ><button
                  type="button"
                  class="shrink-0 text-accent"
                  @click="draft.todos.splice(i, 1)"
                >
                  完成
                </button>
              </div>
            </div>
          </fieldset>
          <div class="flex items-center justify-end gap-3">
            <span class="mr-auto text-xs text-accent" role="status">{{
              dirty ? "尚未保存" : notice
            }}</span>
            <button type="button" class="btn-quiet" :disabled="busy" @click="open(current?.dir)">
              取消更改
            </button>
            <button
              class="btn"
              type="submit"
              :disabled="busy || !draft.dir || (mode === 'edit' && !dirty)"
            >
              <Save :size="15" />
              {{
                busy
                  ? "正在保存…"
                  : mode === "create"
                    ? "创建并登记"
                    : mode === "register"
                      ? "登记项目"
                      : "保存更改"
              }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>
