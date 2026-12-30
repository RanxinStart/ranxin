<script setup lang="ts">
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Grid3x3,
  Heart,
  Images,
  Search,
  X,
} from "@lucide/vue";
import { type GalleryPost, galleryLimits, thumbnailBatchSize } from "@shared/yande";
import { useElementSize, useEventListener } from "@vueuse/core";
import { computed, inject, nextTick, onScopeDispose, type Ref, ref, shallowRef, watch } from "vue";
import { client, errorMessage } from "@/api";
import AppButton from "@/components/base/AppButton.vue";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import SaveSettings from "@/components/yande/SaveSettings.vue";
import YandeViewer from "@/components/yande/YandeViewer.vue";
import { useYandeSave } from "@/composables/useYandeSave";
import { thumbnailQueue } from "@/lib/yande";
import {
  type Favorite,
  filterFavorites,
  forgetFavorite,
  readFavorites,
  rememberFavorite,
} from "@/lib/yandeStorage";

const active = inject<Ref<boolean>>("v5WindowActive", ref(true));
const {
  options,
  logs,
  directory,
  canPick,
  settings,
  save,
  pick,
  useDownloads,
  restoreFailed,
  pending,
  feedback,
  problem,
  notify,
} = useYandeSave();
const favorites = shallowRef<Favorite[]>([]);
const favoritesOnly = ref(false);
const ready = ref(false);
const savingIds = ref(new Set<number>());
const ids = computed(() => new Set(favorites.value.map((p) => p.id)));
const hovered = shallowRef<GalleryPost>();
const initial = readFavorites()
  .then((items) => {
    favorites.value = items;
    ready.value = true;
  })
  .catch(() => notify("无法读取本地收藏，请检查存储空间", true));
const scroller = ref<HTMLElement>();
const { width } = useElementSize(scroller);
const customSize = ref<number>();
const tileSize = computed(
  () =>
    customSize.value ??
    Math.round(
      Math.max(96, Math.min(width.value * 0.12, Math.max(160, Math.min(244, width.value * 0.055)))),
    ),
);
const quick = [
  ["landscape", "风景"],
  ["original", "原创"],
  ["rating:safe", "全年龄"],
] as const;
const query = ref("");
const tags = ref("");
const limit = ref(100);
const page = ref(1);
const matching = computed(() => filterFavorites(favorites.value, tags.value));
const posts = shallowRef<GalleryPost[]>([]);
const selected = ref<number | null>(null);
const selection = computed(() =>
  selected.value === null ? undefined : posts.value[selected.value],
);
const busy = ref(false);
const error = ref("");
const failed = ref(new Set<number>());
const recovered = ref(new Map<number, string>());
const retrying = ref(false);
let thumbnails = new AbortController();
const loaded = ref(0);
const generation = ref(0);
let queue = thumbnailQueue([]);
let request: AbortController | undefined;
const canNext = computed(
  () =>
    !busy.value &&
    (favoritesOnly.value
      ? page.value * limit.value < matching.value.length
      : page.value < 10000 && posts.value.length === limit.value),
);
function advance(next: number) {
  loaded.value = next - queue.waiting;
  if (queue.waiting) void recoverBatch();
}

async function recoverBatch(manual = false) {
  if (retrying.value) return;
  const { signal } = thumbnails;
  const indices = [...(manual ? failed.value : queue.unfinished)];
  retrying.value = true;
  let next = loaded.value;
  for (let offset = 0; offset < indices.length; offset += thumbnailBatchSize) {
    const batch = indices.slice(offset, offset + thumbnailBatchSize);
    let images: string[] = [];
    try {
      const response = await client.post<string[]>(
        "/yande/thumbnails",
        batch.map((i) => posts.value[i]?.thumb),
        { signal, headers: { "x-ranxin-action": "yande" }, timeout: 35000 },
      );
      if (Array.isArray(response.data)) images = response.data;
    } catch (e) {
      if (!signal.aborted && (e as { response?: { status: number } }).response?.status === 404)
        notify("请保存当前工作并重开工作台，启用缩略图接口", true);
    }
    if (signal.aborted) return;
    for (const [j, i] of batch.entries()) {
      const src = images[j];
      if (src?.startsWith("data:image/")) {
        recovered.value.set(i, src);
        failed.value.delete(i);
      } else {
        recovered.value.delete(i);
        failed.value.add(i);
      }
      if (!manual) next = queue.settle(i);
    }
  }
  retrying.value = false;
  if (!manual) advance(next);
}

function failThumbnail(event: Event, index: number) {
  if ((event.target as HTMLImageElement).isConnected) failed.value.add(index);
}

function showPosts(data: GalleryPost[]) {
  thumbnails.abort();
  thumbnails = new AbortController();
  retrying.value = false;
  recovered.value.clear();
  generation.value++;
  hovered.value = undefined;
  failed.value.clear();
  posts.value = data;
  queue = thumbnailQueue(data);
  advance(queue.first);
}
function showFavorites() {
  page.value = Math.min(page.value, Math.max(1, Math.ceil(matching.value.length / limit.value)));
  const start = (page.value - 1) * limit.value;
  showPosts(matching.value.slice(start, start + limit.value));
  if (selected.value !== null)
    selected.value = posts.value.length ? Math.min(selected.value, posts.value.length - 1) : null;
}
async function toggle(post: GalleryPost) {
  if (!ready.value || savingIds.value.has(post.id)) return;
  savingIds.value.add(post.id);
  try {
    if (ids.value.has(post.id)) {
      await forgetFavorite(post.id);
      favorites.value = favorites.value.filter((p) => p.id !== post.id);
      notify("已取消收藏");
    } else {
      const item = { ...post, savedAt: Date.now() };
      await rememberFavorite(item);
      favorites.value = [item, ...favorites.value];
      notify("已加入收藏");
    }
    if (favoritesOnly.value) showFavorites();
  } catch {
    notify("本地收藏更新失败，请检查存储空间", true);
  } finally {
    savingIds.value.delete(post.id);
  }
}

function saveThumbnail(post: GalleryPost) {
  return save({ id: post.id, url: post.thumb });
}
function openTile(event: MouseEvent, post: GalleryPost, index: number) {
  if (event.getModifierState(options.value.shortcut)) void saveThumbnail(post);
  else selected.value = index;
}
useEventListener(window, "keydown", (event) => {
  if (!active.value || selected.value !== null || settings.value || !hovered.value || event.repeat)
    return;
  if (event.altKey && event.shiftKey && event.code === "KeyS") {
    event.preventDefault();
    void saveThumbnail(hovered.value);
  }
});

let previous = {
  page: 1,
  query: "",
  tags: "",
  limit: 100,
  top: 0,
  data: undefined as GalleryPost[] | undefined,
};
async function switchMode(local: boolean) {
  if (local === favoritesOnly.value) return;
  if (local) {
    previous = {
      page: page.value,
      query: query.value,
      tags: tags.value,
      limit: limit.value,
      top: scroller.value?.scrollTop ?? 0,
      data: busy.value || error.value ? undefined : posts.value,
    };
    favoritesOnly.value = true;
    query.value = "";
    search();
  } else {
    favoritesOnly.value = false;
    query.value = previous.query;
    tags.value = previous.tags;
    limit.value = previous.limit;
    page.value = previous.page;
    if (previous.data) {
      request?.abort();
      busy.value = false;
      error.value = "";
      showPosts(previous.data);
    } else await load(previous.page);
    await nextTick();
    scroller.value?.scrollTo(0, previous.top);
  }
}

async function load(number: number) {
  request?.abort();
  const current = new AbortController();
  request = current;
  selected.value = null;
  busy.value = true;
  page.value = number;
  showPosts([]);
  error.value = "";
  scroller.value?.scrollTo(0, 0);
  try {
    if (favoritesOnly.value) {
      await initial;
      if (current.signal.aborted) return;
      if (!ready.value) throw Error("本地收藏不可用");
      showFavorites();
      return;
    }
    const { data } = await client.get<GalleryPost[]>("/yande/posts", {
      headers: { "x-ranxin-action": "yande" },
      params: { tags: tags.value, limit: limit.value, page: number },
      signal: current.signal,
      timeout: 40000,
    });
    if (current.signal.aborted) return;
    if (!Array.isArray(data)) throw new Error("图集数据异常，请重新查询");
    showPosts(data);
  } catch (e) {
    if (!current.signal.aborted) error.value = errorMessage(e);
  } finally {
    if (!current.signal.aborted) busy.value = false;
  }
}

function search() {
  tags.value = query.value.trim();
  void load(1);
}
function addTag(tag: string, toggle = false) {
  const parts = new Set(query.value.split(/\s+/).filter(Boolean));
  if (toggle && parts.has(tag)) parts.delete(tag);
  else parts.add(tag);
  query.value = [...parts].join(" ");
  search();
}
async function closeViewer() {
  const index = selected.value;
  selected.value = null;
  await nextTick();
  scroller.value
    ?.querySelectorAll<HTMLButtonElement>(".open-tile")
    [index ?? 0]?.focus({ preventScroll: true });
}
watch(
  active,
  (shown) => {
    if (shown && !request) search();
  },
  { immediate: true },
);
onScopeDispose(() => {
  request?.abort();
  thumbnails.abort();
});
</script>

<template>
  <div class="relative h-full min-w-0" data-yande>
    <AppWorkspace label="Yande 图集" :scroll="false" :inert="selected !== null || settings">
      <template #toolbar>
        <div class="flex items-center gap-0.5 rounded-lg bg-paper-deep p-0.5">
          <AppButton
            size="sm"
            variant="segment"
            :aria-pressed="!favoritesOnly"
            @click="switchMode(false)"
            ><Images :size="14" />图集</AppButton
          >
          <AppButton
            size="sm"
            variant="segment"
            :aria-pressed="favoritesOnly"
            @click="switchMode(true)"
            ><Heart :size="14" :class="favoritesOnly ? 'fill-rose-500 text-rose-500' : ''" />收藏
            {{ favorites.length }}</AppButton
          >
        </div>
        <form
          class="flex min-w-0 max-w-2xl flex-[1_1_16rem] items-center gap-1.5"
          @submit.prevent="search"
        >
          <label
            class="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-line bg-surface px-2 focus-within:border-accent"
          >
            <Search :size="15" class="shrink-0 text-ink-soft" />
            <input
              v-model="query"
              class="h-8 min-w-0 flex-1 border-none bg-transparent text-sm outline-none"
              aria-label="搜索标签"
              :placeholder="favoritesOnly ? '在收藏中搜索标签或编号' : '搜索标签，用空格分隔'"
              maxlength="300"
              autocomplete="off"
            >
            <AppButton
              v-if="query"
              size="sm"
              variant="ghost"
              icon-label="清空搜索"
              @click="
                query = '';
                search();
              "
              ><X :size="14" /></AppButton
            >
          </label>
          <AppButton type="submit" size="sm" variant="primary">搜索</AppButton>
        </form>
        <div class="flex items-center gap-0.5">
          <AppButton
            v-for="[ tag, label ] in quick"
            :key="tag"
            size="sm"
            variant="segment"
            :aria-pressed="tags.split(' ').includes(tag)"
            @click="addTag(tag, true)"
            >{{
              label
            }}</AppButton
          >
        </div>
        <div class="ml-auto flex flex-wrap items-center gap-2 text-xs text-ink-soft">
          <AppButton size="sm" variant="ghost" icon-label="快捷保存设置" @click="settings = true"
            ><Download :size="16" /></AppButton
          >
          <label class="flex items-center gap-1.5" title="调整缩略图大小">
            <Grid3x3 :size="15" />
            <input
              type="range"
              min="80"
              max="320"
              :value="tileSize"
              class="w-20 accent-accent @min-[900px]/app:w-32"
              aria-label="缩略图大小"
              @input="customSize = ($event.target as HTMLInputElement).valueAsNumber"
            >
          </label>
          <select
            v-model.number="limit"
            class="rounded-lg border border-line bg-surface px-1 py-1.5 text-ink"
            aria-label="每页图片数量"
            @change="search"
          >
            <option v-for="n in galleryLimits" :key="n" :value="n">{{ n }} 张/页</option>
          </select>
        </div>
      </template>
      <div ref="scroller" class="h-full overflow-auto overscroll-contain" :aria-busy="busy">
        <p
          v-if="error"
          class="grid h-full place-content-center justify-items-center gap-3 p-4 text-sm"
          role="alert"
        >
          {{ error }}<AppButton size="sm" @click="load(page)">重新加载</AppButton>
        </p>
        <p
          v-else-if="!busy && !posts.length"
          class="grid h-full place-content-center text-sm text-ink-soft"
        >
          {{
            favoritesOnly && !favorites.length
              ? "还没有收藏，点击图片右上角的爱心即可收藏。"
              : page > 1
                ? "已到末页，请返回上一页。"
                : "没有找到图片，试试其他标签。"
          }}
        </p>
        <div v-else :key="generation" class="album" :style="{ '--tile': `${tileSize}px` }">
          <template v-if="busy">
            <div
              v-for="index in limit"
              :key="index"
              class="tile motion-safe:animate-pulse"
              aria-hidden="true"
            ></div>
          </template>
          <template v-else>
            <div
              v-for="(post, i) in posts"
              :key="post.id"
              class="tile group"
              @pointerenter="hovered = post"
              @pointerleave="hovered = undefined"
            >
              <button
                type="button"
                class="open-tile absolute inset-0"
                :aria-label="`预览作品 ${post.id}`"
                :title="`${options.shortcut} + 单击保存缩略图`"
                @click="openTile($event, post, i)"
              >
                <span v-if="failed.has(i) || !post.thumb" class="text-xs text-ink-soft"
                  >查看作品 #{{ post.id }}</span
                >
                <img
                  v-else-if="recovered.has(i)"
                  :src="recovered.get(i)"
                  loading="eager"
                  decoding="async"
                  referrerpolicy="no-referrer"
                  alt=""
                  class="absolute inset-0 size-full object-cover object-[50%_36%] motion-safe:transition-transform group-hover:scale-105"
                  @error="failThumbnail($event, i)"
                >
                <span
                  class="absolute inset-x-0 bottom-0 flex justify-between bg-linear-to-t from-black/75 px-2 pt-5 pb-1.5 text-xs text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                  >#{{ post.id }} <span>评分 {{ post.score }}</span></span
                >
              </button>
              <button
                type="button"
                class="heart"
                :aria-label="`${ids.has(post.id) ? '取消收藏' : '收藏'}作品 ${post.id}`"
                :aria-pressed="ids.has(post.id)"
                :title="ids.has(post.id) ? '取消收藏' : '收藏'"
                :disabled="!ready || savingIds.has(post.id)"
                @click.stop="toggle(post)"
              >
                <Heart :size="17" :fill="ids.has(post.id) ? 'currentColor' : 'none'" />
              </button>
            </div>
          </template>
        </div>
      </div>
      <template #status>
        <span role="status" class="min-w-0 flex-1 truncate">
          {{
            busy
              ? "正在查询 yande.re…"
              : error
                ? "查询失败"
                : loaded < posts.length
                  ? `缩略图 ${loaded} / ${posts.length}`
                  : `本页 ${posts.length} 张`
          }}
          <span v-if="retrying"> · 正在加载缩略图</span>
          <span v-else-if="failed.size"> · {{ failed.size }} 张缩略图加载失败</span>
          <span v-if="tags"> · {{ tags }}</span>
        </span>
        <div class="flex items-center gap-1">
          <AppButton
            v-if="failed.size && !retrying && loaded === posts.length"
            size="sm"
            @click="recoverBatch(true)"
            >重试失败图片</AppButton
          >
          <AppButton
            size="sm"
            variant="ghost"
            icon-label="上一页"
            :disabled="busy || page === 1"
            @click="load(page - 1)"
            ><ChevronLeft :size="16" /></AppButton
          >
          <span class="tabular-nums">第 {{ page }} 页</span>
          <AppButton
            size="sm"
            variant="ghost"
            icon-label="下一页"
            :disabled="!canNext"
            @click="load(page + 1)"
            ><ChevronRight :size="16" /></AppButton
          >
        </div>
      </template>
    </AppWorkspace>
    <YandeViewer
      v-if="selected !== null && selection"
      :post="selection"
      :posts="posts"
      :thumbnail="recovered.get(selected)"
      :count="posts.length"
      :index="selected"
      :favorite="ids.has(selection.id)"
      :shortcut="options.shortcut"
      @favorite="toggle(selection)"
      @save="save"
      @change="selected = $event"
      @close="closeViewer"
      @tag="addTag"
    />
    <SaveSettings
      v-if="settings"
      v-model="options"
      :can-pick="canPick"
      :folder="directory?.name"
      :logs="logs"
      @clear="logs = []"
      @close="settings = false"
      @pick="pick"
      @use-downloads="useDownloads"
      :folder-error="restoreFailed"
    />
    <div
      v-if="feedback || pending"
      role="status"
      class="pointer-events-none absolute bottom-12 left-1/2 z-30 max-w-[90%] -translate-x-1/2 rounded-xl px-4 py-2 text-center text-xs break-all text-white shadow-lg"
      :class="problem && feedback ? 'bg-rose-800' : 'bg-slate-900/95'"
    >
      {{ feedback }}
      <span v-if="pending">正在保存{{ pending > 1 ? ` · ${pending} 张` : "" }}…</span>
    </div>
  </div>
</template>

<style scoped>
.album {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(var(--tile), 100%), 1fr));
  gap: 4px;
  padding: 4px;
}
.tile {
  position: relative;
  min-width: min(var(--tile), 100%);
  max-width: 40rem;
  aspect-ratio: 1;
  border-radius: 5px;
  overflow: hidden;
  background: var(--color-paper-deep);
  cursor: pointer;
}
.heart {
  position: absolute;
  top: 5px;
  right: 5px;
  display: grid;
  place-items: center;
  height: 30px;
  width: 30px;
  border-radius: 50%;
  color: white;
  background: rgb(22 17 32 / 48%);
  cursor: pointer;
  transition: background 0.15s;
}
.heart:hover {
  background: rgb(22 17 32 / 78%);
}
.heart[aria-pressed="true"] {
  color: #e82458;
  background: #fffc;
}
.open-tile:focus-visible,
.heart:focus-visible {
  outline: 3px solid var(--color-accent);
  outline-offset: -3px;
}
</style>
