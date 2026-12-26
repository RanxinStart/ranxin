<script setup lang="ts">
import {
  Braces,
  ChevronRight,
  Code2,
  FileText,
  Folder,
  Image,
  Layers3,
  Network,
  Video,
} from "@lucide/vue";
import { computed } from "vue";
import type { ArtifactView } from "@/types/workbench";
import { type StudioNode, studioKindLabels } from "./creativeProjectModel";
import { type StudioNodePosition, studioHeadHeight, studioNodeWidth } from "./creativeTopology";
import StudioOverviewArtwork from "./StudioOverviewArtwork.vue";
import StudioResourceActions from "./StudioResourceActions.vue";
import StudioResourceMenu from "./StudioResourceMenu.vue";

const props = defineProps<{
  position: StudioNodePosition;
  focused: boolean;
  expanded: boolean;
  projectId: string;
}>();
const emit = defineEmits<{
  focusNode: [node: StudioNode];
  toggle: [node: StudioNode];
  open: [artifact: ArtifactView, trigger: EventTarget | null];
}>();
const icons = { image: Image, svg: Image, html: Code2, json: Braces, video: Video, file: FileText };
const n = computed(() => props.position.node);
const icon = computed(() => {
  if (n.value.asset) return icons[n.value.asset.artifact.kind];
  return n.value.kind === "project" ? Network : n.value.kind === "work" ? Layers3 : Folder;
});
function focusFromTab(event: FocusEvent) {
  if (event.target instanceof HTMLElement && event.target.matches(":focus-visible"))
    emit("focusNode", n.value);
}
</script>

<template>
  <StudioResourceMenu :artifact="n.asset?.artifact">
    <article
      :data-studio-node="n.key"
      :data-focused="focused ? '' : undefined"
      class="absolute isolate select-none overflow-hidden rounded-xl border bg-surface text-ink shadow-sm motion-safe:transition-[top,height,left] motion-safe:duration-200"
      :class="focused ? 'z-10 border-accent ring-1 ring-accent/30 shadow-md' : 'border-line'"
      :style="{
        left: `${position.x}px`,
        top: `${position.y}px`,
        width: `${studioNodeWidth}px`,
        height: `${position.height}px`,
      }"
    >
      <div
        class="flex min-w-0 items-center"
        :class="n.kind === 'project' ? 'bg-accent-soft/75' : 'bg-paper/60'"
        :style="{ height: `${studioHeadHeight - 2}px` }"
      >
        <button
          type="button"
          class="flex h-full min-w-0 flex-1 items-center gap-2.5 px-2.5 text-left outline-offset-[-2px] hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
          :aria-expanded="focused"
          :title="n.title"
          data-studio-node-select
          @click="emit('focusNode', n)"
          @focus="focusFromTab"
        >
          <StudioOverviewArtwork
            v-if="n.asset && (n.asset.artifact.kind === 'image' || n.asset.artifact.kind === 'svg')"
            :entry="n.asset"
            :icon-size="16"
            fit="cover"
            data-studio-image-icon
            class="size-10 shrink-0 border border-line bg-surface shadow-xs"
          />
          <span
            v-else
            class="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent"
          >
            <component :is="icon" :size="16" aria-hidden="true" />
          </span>
          <span class="min-w-0">
            <span class="block truncate text-[13px] font-semibold">{{ n.title }}</span>
            <span
              v-if="n.asset"
              class="block truncate text-[10px] text-ink-soft"
              :title="n.asset.unmapped ? n.asset.artifact.path : n.asset.groupTitle"
              >{{
                n.asset.unmapped ? n.asset.directory : studioKindLabels[n.asset.artifact.kind]
              }}</span
            >
            <span v-else class="block truncate text-[10px] text-ink-soft"
              >{{ n.count }} 件资源</span
            >
          </span>
        </button>
        <button
          v-if="n.children.length"
          type="button"
          data-studio-toggle
          class="mr-2 grid size-7 shrink-0 place-items-center rounded-lg border border-line/80 bg-surface text-ink-soft hover:border-accent/50 hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
          :aria-expanded="expanded"
          :aria-label="(expanded ? '收起子节点：' : '展开子节点：') + n.title"
          :title="expanded ? '收起子节点' : '展开子节点'"
          @click="emit('toggle', n)"
        >
          <ChevronRight
            :size="14"
            aria-hidden="true"
            class="motion-safe:transition-transform motion-safe:duration-200"
            :class="expanded ? 'rotate-90' : ''"
          />
        </button>
      </div>
      <Transition
        enter-active-class="motion-safe:transition-opacity motion-safe:duration-200"
        leave-active-class="motion-safe:transition-opacity motion-safe:duration-150"
        enter-from-class="opacity-0"
        leave-to-class="opacity-0"
      >
        <div
          v-if="focused"
          data-studio-node-detail
          class="min-w-0 border-t border-line px-2.5 pt-2"
        >
          <p
            v-if="n.description"
            class="line-clamp-2 break-all text-[11px] leading-4 text-ink-soft"
            :title="n.description"
          >
            {{ n.description }}
          </p>
          <template v-if="n.asset">
            <div class="my-2 min-w-0 rounded-md border border-line bg-paper/70 px-2 py-1">
              <p class="truncate text-[11px] font-medium" :title="n.asset.filename">
                {{ n.asset.filename }}
              </p>
              <p
                class="mt-0.5 truncate font-mono text-[10px] text-ink-soft"
                :title="n.asset.artifact.path"
              >
                {{ n.asset.directory }}
              </p>
            </div>
            <p v-if="n.asset.artifact.storage === 'pending'" class="mb-1 text-[10px] text-ochre">
              待落盘，暂无文件
            </p>
            <p
              v-else-if="n.asset.artifact.fileState === 'missing'"
              class="mb-1 text-[10px] text-ochre"
            >
              文件缺失
            </p>
            <StudioResourceActions
              :artifact="n.asset.artifact"
              :project-id="projectId"
              compact
              @open="(asset, trigger) => emit('open', asset, trigger)"
            />
          </template>
          <p v-else class="mt-2 text-[11px] text-ink-soft">{{ n.children.length }} 个直接子节点</p>
        </div>
      </Transition>
    </article>
  </StudioResourceMenu>
</template>
