<script setup lang="ts">
import type { CSSProperties } from "vue";
import { computed, ref } from "vue";
import type { RuleDesign } from "@/types/rules";

const props = defineProps<{ design: RuleDesign }>();
const paused = ref(false);
const replayKey = ref(0);
const letterNote = ref("可以慢慢靠近，但请先敲门。");
const selectedObject = ref("缎带");
const dialogueIndex = ref(0);
const letterDialog = ref<HTMLDialogElement | null>(null);
const palette = computed(() => props.design.palette ?? []);
const samples = computed(() => props.design.gallery?.samples ?? []);
const typography = computed(() => props.design.typography ?? []);
const color = (token: string, fallback: string) =>
  palette.value.find((entry) => entry.token === token)?.value ?? fallback;
const themeStyle = computed(
  () =>
    ({
      "--jir-ink": color("jir-ink", "#111014"),
      "--jir-paper": color("jir-paper", "#f7f1ec"),
      "--jir-wine": color("jir-wine", "#7b1e3a"),
      "--jir-pink": color("jir-hot-pink", "#ff3d7f"),
      "--jir-grey": color("jir-grey-pink", "#d8a3b4"),
      "--jir-fade": `${props.design.gallery?.motion.fadeMs ?? 600}ms`,
      "--jir-transition": `${props.design.gallery?.motion.transitionMs ?? 180}ms`,
    }) as CSSProperties,
);
const lines = [
  ["黑羽", "别靠太近。会被记住的。"],
  ["黑羽", "我不是不想说。是还没想好怎么说。"],
  ["旁白", "话说得很轻，指尖却把缎带攥紧了。"],
];
const evidence = [
  ["缎带", "柔软，也可以划出边界。", "黑缎 / 手工结形"],
  ["心锁", "留下钥匙，暂时不交出答案。", "酒红珐琅 / 心形锁"],
  ["厚底靴", "看起来很重，走起来却很坚定。", "皮革 / 厚底"],
] as const;
const openLetter = () => letterDialog.value?.showModal();
const closeLetter = () => letterDialog.value?.close();
</script>

<template>
  <section id="design-preview" class="jirai-gallery" :style="themeStyle">
    <aside id="design-reference" class="jir-reference">
      <p class="jir-kicker">OPTIONAL REFERENCE</p>
      <h2>可选设计参考 · 按需采用</h2>
      <p>{{ design.usage?.summary ?? "按实际内容选择适用的构图、组件与动效。" }}</p>
    </aside>

    <header class="jir-hero">
      <p class="jir-kicker">{{ design.layout ?? "JIRAI COMIC" }} / 缎带警戒线</p>
      <h2>{{ design.title }}</h2>
      <p>{{ design.subtitle }}</p>
      <blockquote v-if="design.dialogue">{{ design.dialogue }}</blockquote>
    </header>

    <section v-if="samples.length" aria-labelledby="jir-gallery-title">
      <div class="jir-heading">
        <div>
          <p class="jir-kicker">FIVE FICTIONAL SCENES</p>
          <h2 id="jir-gallery-title">把理念放进不同的画面里</h2>
        </div>
        <div class="jir-actions">
          <button type="button" @click="replayKey++">重播演示</button>
          <button type="button" :aria-pressed="paused" @click="paused = !paused">
            {{ paused ? "继续动效" : "暂停动效" }}
          </button>
        </div>
      </div>
      <nav class="jir-nav" aria-label="设计样张">
        <a
          v-for="(sample, index) in samples"
          :key="sample.id"
          :href="`#design-sample-${sample.id}`"
        >
          {{ String(index + 1).padStart(2, "0") }}
          · {{ sample.title }}
        </a>
      </nav>

      <div :key="replayKey" class="jir-samples" :class="{ 'motion-paused': paused }">
        <article
          v-for="(sample, sampleIndex) in samples"
          :id="`design-sample-${sample.id}`"
          :key="sample.id"
          class="jir-sample"
        >
          <header class="jir-sample-head">
            <h3><span>{{ String(sampleIndex + 1).padStart(2, "0") }}</span>{{ sample.title }}</h3>
            <span>#design-sample-{{ sample.id }}</span>
          </header>
          <div class="jir-stage">
            <template v-if="sample.kind === 'opening'">
              <div class="jir-cover">
                <header><span>RANXIN / COMIC ATELIER</span><span>VOL. 03</span></header>
                <div class="jir-cover-copy">
                  <p class="jir-kicker">地雷漫画 / 缎带警戒线</p>
                  <h4>危险地<br><em>可爱。</em></h4>
                  <p class="jir-cover-en">DANGER / SO SWEET</p>
                  <a href="#design-sample-dialogue">翻开这一话 <span aria-hidden="true">↗</span></a>
                </div>
                <figure class="jir-portrait" role="img" aria-label="原创漫画角色占位">
                  <img
                    v-if="design.illustration"
                    :src="design.illustration"
                    alt="原创黑发双马尾漫画角色"
                  >
                  <span v-else aria-hidden="true">黒<br>羽</span>
                  <figcaption>ORIGINAL CHARACTER</figcaption>
                </figure>
              </div>
            </template>

            <template v-else-if="sample.kind === 'dialogue'">
              <div class="jir-dialogue">
                <header>
                  <span>SCENE 01</span>
                  <p>一句话，<strong>两种距离。</strong></p>
                </header>
                <div class="jir-cut">
                  <div class="jir-cut-main">
                    <span class="jir-frame">01</span>
                    <div class="jir-bubble">
                      <b>{{ lines[dialogueIndex]?.[0] }}</b>
                      <p>{{ lines[dialogueIndex]?.[1] }}</p>
                    </div>
                    <span class="jir-sfx" aria-hidden="true">ドキ</span>
                  </div>
                  <aside>
                    <span>她没有后退。</span>
                    <p>只是把缎带<br>又绕紧了一点。</p>
                    <b aria-hidden="true">♡</b>
                  </aside>
                </div>
                <fieldset class="jir-line-tabs" aria-label="台词校样选择">
                  <button
                    v-for="(line, index) in lines"
                    :key="line[1]"
                    type="button"
                    :aria-pressed="dialogueIndex === index"
                    @click="dialogueIndex = index"
                  >
                    0{{ index + 1 }} / {{ ["嘴硬", "迟疑", "旁白"][index] }}
                  </button>
                </fieldset>
              </div>
            </template>
            <template v-else-if="sample.kind === 'collection'">
              <div class="jir-evidence">
                <header>
                  <p class="jir-kicker">PRIVATE EVIDENCE</p>
                  <h4>物件全都知道。</h4>
                </header>
                <fieldset class="jir-object-board" aria-label="证物选择">
                  <button
                    v-for="(item, index) in evidence"
                    :key="item[0]"
                    type="button"
                    :aria-pressed="selectedObject === item[0]"
                    @click="selectedObject = item[0]"
                  >
                    <span class="jir-object-symbol" aria-hidden="true">{{
                      ["🎀", "♡", "⌇"][index]
                    }}</span>
                    <b>{{ String(index + 1).padStart(2, "0") }} · {{ item[0] }}</b>
                    <small>{{ selectedObject === item[0] ? "已选印记" : "查看证物" }}</small>
                  </button>
                </fieldset>
                <div class="jir-object-file" aria-live="polite">
                  <b>{{ selectedObject }}</b>
                  <p>{{ evidence.find((item) => item[0] === selectedObject)?.[1] }}</p>
                  <small>{{ evidence.find((item) => item[0] === selectedObject)?.[2] }}</small>
                </div>
              </div>
            </template>
            <template v-else-if="sample.kind === 'reading'">
              <div class="jir-spread">
                <aside>
                  <span>MONOLOGUE / 04</span>
                  <h4>想靠近。<br><em>但不说。</em></h4>
                  <p>把锋利留给封面，<br>把没说完的话留在这里。</p>
                </aside>
                <article>
                  <p class="jir-kicker">未公开的内心独白</p>
                  <h5>致那个没有走开的人：</h5>
                  <p>今天我又说了那句“别靠太近”。说完以后，却把旁边的位置多空出了一点。</p>
                  <blockquote>有些边界，是为了让靠近变得认真。</blockquote>
                  <p>如果明天还遇见，我也许仍然会嘴硬。但那张想递给你的纸，我已经折好了。</p>
                </article>
              </div>
            </template>
            <template v-else>
              <div class="jir-mailroom">
                <header>
                  <p class="jir-kicker">BOUNDARIES / 心门封缄</p>
                  <h4>先留张纸条。</h4>
                </header>
                <fieldset class="jir-note-options" aria-label="纸条选择">
                  <button
                    type="button"
                    :aria-pressed="letterNote.startsWith('可以')"
                    @click="letterNote = '可以慢慢靠近，但请先敲门。'"
                  >
                    可以靠近。<small>但请先敲门。</small>
                  </button>
                  <button
                    type="button"
                    :aria-pressed="letterNote.startsWith('今天')"
                    @click="letterNote = '今天想安静一点，纸条请留在门边。'"
                  >
                    今天，想安静。<small>纸条留在门边。</small>
                  </button>
                </fieldset>
                <div class="jir-envelope">
                  <span>TO / 一个懂得等候的人</span>
                  <button type="button" @click="openLetter" aria-label="拆开封缄，预览纸条">
                    ♡<b>拆开封缄</b>
                  </button>
                  <p aria-live="polite">当前纸条：{{ letterNote }}</p>
                </div>
                <dialog ref="letterDialog" class="jir-dialog" aria-labelledby="jir-dialog-title">
                  <p class="jir-kicker">THE NOTE INSIDE</p>
                  <h3 id="jir-dialog-title">这一次，把话说完整。</h3>
                  <p>{{ letterNote }}</p>
                  <button type="button" @click="closeLetter">把纸条折好</button>
                </dialog>
              </div>
            </template>
          </div>
          <p class="jir-description">
            <span>{{ sample.description }}</span><span>依据：{{ sample.basis }}</span>
          </p>
        </article>
      </div>
      <aside v-if="design.gallery?.motion.description" id="design-motion" class="jir-motion">
        <h3>动效也属于设计本身</h3>
        <p>{{ design.gallery.motion.description }}</p>
      </aside>
    </section>

    <section v-if="palette.length" id="palette" class="jir-palette">
      <h2>配色表</h2>
      <div class="jir-palette-grid">
        <article v-for="entry in palette" :key="entry.label">
          <div :style="{ backgroundColor: entry.value }" />
          <strong>{{ entry.label }}</strong><code>{{ entry.value }}</code>
        </article>
      </div>
    </section>
    <section v-if="typography.length" id="typography" class="jir-type">
      <h2>字体层次</h2>
      <div class="jir-type-grid">
        <article v-for="entry in typography" :key="entry.label">
          <p>{{ entry.label }}</p>
          <strong>{{ entry.sample }}</strong><small>{{ entry.reason }}</small>
        </article>
      </div>
    </section>
  </section>
</template>
<style scoped src="./RuleDesignJirai.css"></style>
