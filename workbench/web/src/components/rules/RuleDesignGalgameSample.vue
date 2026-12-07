<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, toRefs } from "vue";
import type { RuleDesign } from "@/types/rules";

type Sample = NonNullable<RuleDesign["gallery"]>["samples"][number];
const props = defineProps<{ design: RuleDesign; sample: Sample; paused: boolean }>();
const { design, sample } = toRefs(props);
const choice = ref(-1);
const artwork = ref(0);
const chapter = ref(0);
const dialogueText = ref("");
const dialog = ref<HTMLDialogElement | null>(null);
const reducedMotion = ref(false);
const fullDialogue = computed(() => props.design.dialogue ?? "月光落在书页上，故事从此刻开始。");
const dialogueCharacters = computed(() => [...fullDialogue.value]);
const chapters = [
  { title: "把星光写进序章", label: "序章 · 相遇" },
  { title: "月光抵达之前", label: "第一章 · 等待" },
  { title: "在庭院的尽头", label: "第二章 · 回声" },
];
const selectedChapter = computed(() => chapters[chapter.value] ?? chapters[0]);
const artworks = [
  { name: "月影书简", note: "在安静的夜色里，寻找故事的回声。", tone: "night" },
  { name: "樱色回廊", note: "让樱粉成为小小的情感锚点。", tone: "sakura" },
  { name: "白昼的碎片", note: "以天青与暖白，打开另一种情绪。", tone: "dawn" },
];
let timer: number | undefined;
let motionQuery: MediaQueryList | undefined;

function stopTyping(): void {
  if (timer !== undefined) window.clearInterval(timer);
  timer = undefined;
}

function showFullDialogue(): void {
  stopTyping();
  dialogueText.value = fullDialogue.value;
}

function replayDialogue(): void {
  stopTyping();
  dialogueText.value = "";
  if (reducedMotion.value) {
    showFullDialogue();
    return;
  }
  let index = 0;
  const duration = props.design.gallery?.motion.textMs ?? 1800;
  const interval = Math.max(
    20,
    Math.min(80, duration / Math.max(dialogueCharacters.value.length, 1)),
  );
  timer = window.setInterval(() => {
    if (props.paused) return;
    index += 1;
    dialogueText.value = dialogueCharacters.value.slice(0, index).join("");
    if (index >= dialogueCharacters.value.length) stopTyping();
  }, interval);
}

function moveChoice(event: KeyboardEvent): void {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const buttons = [...(event.currentTarget as HTMLElement).querySelectorAll("button")];
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
  if (index < 0) return;
  event.preventDefault();
  buttons[(index + (event.key === "ArrowDown" ? 1 : buttons.length - 1)) % buttons.length]?.focus();
}

function openDialog(): void {
  if (dialog.value && !dialog.value.open) dialog.value.showModal();
}

function onMotionChange(event: MediaQueryListEvent): void {
  reducedMotion.value = event.matches;
  if (event.matches) showFullDialogue();
}

onMounted(() => {
  motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  reducedMotion.value = motionQuery.matches;
  motionQuery.addEventListener("change", onMotionChange);
  if (props.sample.kind === "dialogue") replayDialogue();
});
onBeforeUnmount(() => {
  stopTyping();
  motionQuery?.removeEventListener("change", onMotionChange);
});
</script>

<template>
  <div class="gal-stage">
    <div
      v-if="sample.kind === 'opening'"
      class="gal-opening"
      role="img"
      :aria-label="`月色庭院插画：${design.title}`"
    >
      <div class="gal-stars" aria-hidden="true">✦　·　　　✧　　　·　✦</div>
      <div class="gal-moon" aria-hidden="true" />
      <div class="gal-hills" aria-hidden="true" />
      <div class="gal-figure" aria-hidden="true" />
      <div class="gal-opening-copy">
        <p class="gal-kicker">SCENE 01 · 構圖示意</p>
        <p class="gal-japanese">月が、物語をつなぐ。</p>
        <h4>{{ design.title }}</h4>
        <p>在星光与文字之间，留下一次相遇的余地。</p>
        <a href="#design-sample-dialogue">翻开序章 <span aria-hidden="true">→</span></a>
      </div>
    </div>

    <div v-else-if="sample.kind === 'dialogue'" class="gal-dialogue-scene">
      <div class="gal-scene-label">CHAPTER 01 / 月光抵达之前</div>
      <div class="gal-dialogue-layout">
        <div class="gal-dialogue-box">
          <span class="gal-speaker">皓月</span>
          <p class="gal-sr-only">{{ fullDialogue }}</p>
          <p aria-hidden="true">
            {{ dialogueText }}<span v-if="dialogueText !== fullDialogue" class="gal-caret">▌</span>
          </p>
          <div class="gal-dialogue-tools">
            <button type="button" @click="showFullDialogue">显示全文</button>
            <button type="button" @click="replayDialogue">重播台词 →</button>
          </div>
        </div>
        <fieldset class="gal-choices" @keydown="moveChoice">
          <legend class="gal-sr-only">故事选项示意</legend>
          <button type="button" :aria-pressed="choice === 0" @click="choice = 0">
            沿着月光继续走
          </button>
          <button type="button" :aria-pressed="choice === 1" @click="choice = 1">
            把这一刻留在书页里
          </button>
          <p aria-live="polite">
            {{
              choice < 0
                ? "选择只改变本样张中的回应。"
                : choice === 0
                  ? "皓月：那就一起走到庭院尽头吧。"
                  : "皓月：我会替你把这一页收好。"
            }}
          </p>
        </fieldset>
      </div>
    </div>

    <div v-else-if="sample.kind === 'collection'" class="gal-collection">
      <header>
        <p class="gal-kicker">PICKUP / 作品与 CG 示意</p>
        <h4>三种光线，同一个世界。</h4>
      </header>
      <div class="gal-cg-layout">
        <div class="gal-cg-display" :class="`tone-${artworks[artwork]?.tone}`" aria-live="polite">
          <span>0{{ artwork + 1 }} / VISUAL STUDY</span>
          <h5>{{ artworks[artwork]?.name }}</h5>
          <p>{{ artworks[artwork]?.note }}</p>
        </div>
        <fieldset class="gal-cg-choices">
          <legend class="gal-sr-only">切换 CG 示意</legend>
          <button
            v-for="(item, index) in artworks"
            :key="item.name"
            type="button"
            :aria-pressed="artwork === index"
            @click="artwork = index"
          >
            <strong>{{ item.name }}</strong><small>{{ item.note }}</small>
          </button>
        </fieldset>
      </div>
      <p class="gal-muted">点击作品切换场景；样张不会自动轮播。</p>
    </div>

    <div v-else-if="sample.kind === 'reading'" class="gal-reading">
      <fieldset class="gal-chapters">
        <legend>CHAPTER / 章节阅读</legend>
        <button
          v-for="(item, index) in chapters"
          :key="item.label"
          type="button"
          :aria-pressed="chapter === index"
          @click="chapter = index"
        >
          {{ ["序章", "第一章", "第二章"][index] }}
        </button>
      </fieldset>
      <article class="gal-paper" aria-live="polite">
        <p class="gal-kicker">THE GARDEN OF WORDS / 文字层次示意</p>
        <h4>{{ selectedChapter?.title }}</h4>
        <p class="gal-paper-intro">
          “{{ design.typography?.[0]?.sample ?? "有些相遇，适合留在不急于翻动的书页里。" }}”
        </p>
        <div class="gal-paper-columns">
          <p>
            标题像故事的扉页，以衬线的节奏留住情绪。正文回到清楚的无衬线，让较长的文字可以被安静读完。{{
              design.typography?.[0]?.reason
            }}
          </p>
          <aside>
            <span>READING NOTES</span>
            <p>暖白承载文字，樱粉标记章节，金色只作少量点题。</p>
            <p>文案为样张虚构内容。</p>
          </aside>
        </div>
        <footer>{{ selectedChapter?.label }}</footer>
      </article>
    </div>

    <div v-else-if="sample.kind === 'states'" class="gal-state-stage">
      <div>
        <p class="gal-kicker">MENU / 选项与浮层</p>
        <h4>把选择，留给眼前的人。</h4>
        <p>用强调色、描边和微位移传递反馈；键盘也能抵达每个选项。</p>
        <div class="gal-menu">
          <button type="button" @click="openDialog">查看浮层样式 →</button>
          <button type="button" @click="replayDialogue">重播对话动效 ↻</button>
          <button type="button" disabled>不可用选项 · 示意</button>
        </div>
      </div>
      <div class="gal-orbit" aria-hidden="true"><span>4s / 1 → 1.02</span></div>
    </div>

    <div v-else class="gal-fallback">
      <h4>{{ sample.title }}</h4>
      <p>{{ sample.description }}</p>
    </div>
    <dialog
      v-if="sample.kind === 'states'"
      ref="dialog"
      class="gal-dialog"
      aria-labelledby="gal-dialog-title"
    >
      <p class="gal-kicker">SAMPLE ONLY / 浮层示意</p>
      <h3 id="gal-dialog-title">把这一刻，夹进书页里。</h3>
      <p>这里演示半透明层、细边框与滑入效果。按钮只关闭样张浮层，不保存任何内容。</p>
      <button type="button" @click="dialog?.close()">合上书页</button>
    </dialog>
  </div>
</template>
