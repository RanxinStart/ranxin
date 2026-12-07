<script setup lang="ts">
import { toRef } from "vue";
import { useHackerDesign } from "@/composables/useHackerDesign";
import type { RuleDesign } from "@/types/rules";

const props = defineProps<{ design: RuleDesign }>();
const design = toRef(props, "design");
const {
  theme,
  paused,
  busy,
  selectedChoice,
  reply,
  selectedArtwork,
  selectedArtworkName,
  artwork,
  loadMessage,
  bootText,
  decodedText,
  decodeProgress,
  grantedDialog,
  deniedDialog,
  samples,
  typography,
  themeStyle,
  previewCards,
  replayBoot,
  runDecode,
  selectArtwork,
  chooseReply,
  skipMotion,
  togglePause,
  openDialog,
  closeDialog,
} = useHackerDesign(design);
</script>

<template>
  <section
    id="design-preview"
    class="hacker-gallery"
    :class="paused ? 'motion-paused' : ''"
    :data-gh-theme="theme"
    :data-gh-busy="busy"
    :style="themeStyle"
  >
    <aside id="design-reference" class="gh-reference">
      <p class="gh-eyebrow">OPTIONAL REFERENCE</p>
      <h2>可选设计参考 · 按需采用</h2>
      <p>{{ design.usage?.summary ?? "按实际页面内容选择适用的构图、组件与动效。" }}</p>
      <p>
        五个场景用于展示参考范围；实际任务只采用需要的形式。样张中的角色、关系、控件与动画不自动成为业务需求。
      </p>
    </aside>

    <header class="gh-hero">
      <p class="gh-eyebrow">{{ design.layout ?? "HACKER DESIGN" }} / 设计样张</p>
      <h2>{{ design.title }}</h2>
      <p>{{ design.subtitle }}</p>
      <blockquote v-if="design.dialogue">{{ design.dialogue }}</blockquote>
      <p v-if="design.caption" class="gh-caption">{{ design.caption }}</p>
    </header>

    <div v-if="samples.length" class="gh-gallery">
      <div class="gh-gallery-heading">
        <div>
          <p class="gh-eyebrow">GHOST LINE 1984 / 五个场景的设计样张</p>
          <h2>把理念放进不同的画面里</h2>
          <p>仅在本页演示，不改变规则与业务数据。</p>
        </div>
        <fieldset class="gh-controls">
          <legend class="gh-visually-hidden">样张动效控制</legend>
          <button type="button" @click="replayBoot">重播演示</button>
          <button type="button" @click="skipMotion">跳过 / 显示终态</button>
          <button type="button" :aria-pressed="paused" @click="togglePause">
            {{ paused ? "继续动效" : "暂停动效" }}
          </button>
        </fieldset>
      </div>

      <nav class="gh-sample-nav" aria-label="设计样张">
        <a
          v-for="(sample, index) in samples"
          :key="sample.id"
          :href="`#design-sample-${sample.id}`"
        >
          {{ String(index + 1).padStart(2, "0") }}
          · {{ sample.title }}
        </a>
      </nav>

      <article
        v-for="(sample, index) in samples"
        :id="`design-sample-${sample.id}`"
        :key="sample.id"
        class="gh-sample"
      >
        <header class="gh-sample-heading">
          <h3>
            <span>{{ String(index + 1).padStart(2, "0") }}</span>
            {{ sample.title }}
          </h3>
          <a :href="`#design-sample-${sample.id}`">#design-sample-{{ sample.id }}</a>
        </header>

        <div class="gh-screen">
          <p class="gh-meta">GHOST LINE 1984 / 虚构视觉示意</p>

          <template v-if="sample.kind === 'opening'">
            <figure class="gh-banner-figure">
              <figcaption class="gh-visually-hidden">GHOST LINE 1984 ASCII 标题</figcaption>
              <pre class="gh-banner" aria-hidden="true">████  █  █  ███  ████ █████
█     █  █ █   █ █      █
█ ██  ████ █   █ ████   █
█  █  █  █ █   █    █   █
████  █  █  ███  ████   █</pre>
            </figure>
            <p class="gh-sub">L I N E · 1 9 8 4</p>
            <div class="gh-terminal">
              <h4>┤ GHOST.SYS ├</h4>
              <pre>{{ bootText }}</pre>
              <button type="button" @click="replayBoot">[ RUN / 重播开机 ]</button>
              <span class="gh-cursor" aria-hidden="true">█</span>
            </div>
          </template>

          <template v-else-if="sample.kind === 'dialogue'">
            <div class="gh-terminal">
              <h4>┤ NIGHT.BAS ├</h4>
              <div class="gh-list">
                <p><span aria-hidden="true">10</span> PRINT "SIGNAL DETECTED"</p>
                <p><span aria-hidden="true">20</span> PRINT "WHO GOES THERE?"</p>
                <p><span aria-hidden="true">30</span> INPUT A</p>
                <p><span aria-hidden="true">40</span> GOTO 100</p>
              </div>
              <fieldset class="gh-menu">
                <legend class="gh-visually-hidden">叙事选项</legend>
                <button
                  v-for="(choice, choiceIndex) in ['说出暗号', '保持沉默', '切断线路']"
                  :key="choice"
                  type="button"
                  :aria-pressed="selectedChoice === choiceIndex"
                  @click="chooseReply(choiceIndex)"
                >
                  {{ choiceIndex + 1 }}. {{ choice }}
                </button>
              </fieldset>
              <p class="gh-reply" aria-live="polite">{{ reply }}</p>
            </div>
          </template>

          <template v-else-if="sample.kind === 'collection'">
            <div class="gh-terminal">
              <h4>┤ ARCHIVE.DAT ├</h4>
              <fieldset class="gh-tabs">
                <legend class="gh-visually-hidden">ASCII 档案</legend>
                <button
                  v-for="(name, artworkIndex) in ['LOCK', 'EYE', 'TERMINAL']"
                  :key="name"
                  type="button"
                  :aria-pressed="selectedArtwork === artworkIndex"
                  @click="selectArtwork(artworkIndex)"
                >
                  {{ name }}
                </button>
              </fieldset>
              <p aria-live="polite">{{ loadMessage }}</p>
              <figure class="gh-artwork">
                <figcaption class="gh-visually-hidden">
                  {{ selectedArtworkName }} 的 ASCII 图形
                </figcaption>
                <pre aria-hidden="true">{{ artwork }}</pre>
              </figure>
              <p class="gh-sub">REM 字符图形为示意，不对应真实档案。</p>
            </div>
          </template>

          <template v-else-if="sample.kind === 'reading'">
            <div class="gh-terminal">
              <h4>┤ STORY.TXT ├</h4>
              <article class="gh-reading">
                <p class="gh-sub">10 REM ── 第一章 · 信号之外 ──</p>
                <p>
                  凌晨两点，屏幕上只剩一行绿色的光。窗外的城市已经睡去，只有这台老机器还在低声运转，像是在等一句迟到很久的回答。
                </p>
                <p class="gh-highlight">30 PRINT "有些线路，只在夜里才会接通。"</p>
                <p>
                  正文保持连续、完整。氛围由等宽字体、行号和荧光色承担，需要强调时，用青色 PRINT
                  行单独成行。
                </p>
                <p class="gh-sub">
                  50 REM 说明文字靠近所解释的段落。长文没有打字机、闪烁光标或解码动画。
                </p>
                <p>60 GOTO 10</p>
              </article>
            </div>
          </template>

          <template v-else-if="sample.kind === 'states'">
            <div class="gh-terminal">
              <h4>┤ INTERFACE.SYS ├</h4>
              <fieldset class="gh-tabs">
                <legend class="gh-visually-hidden">样张配色</legend>
                <button type="button" :aria-pressed="theme === 'green'" @click="theme = 'green'">
                  磷光绿
                </button>
                <button type="button" :aria-pressed="theme === 'amber'" @click="theme = 'amber'">
                  琥珀
                </button>
                <button type="button" disabled>不可用 · 示意</button>
              </fieldset>
              <p class="gh-sub">Tab 查看焦点；选中项有 &gt; 符号和青色。换肤替换全部样张的主色。</p>
              <p class="gh-code">{{ decodedText }}</p>
              <pre class="gh-progress">{{ decodeProgress }}</pre>
              <div class="gh-tabs">
                <button type="button" @click="runDecode">[ RUN / 解码演示 ]</button>
                <button type="button" @click="openDialog(grantedDialog)">
                  [ ACCESS GRANTED / 示意 ]
                </button>
                <button type="button" @click="openDialog(deniedDialog)">
                  [ ACCESS DENIED / 示意 ]
                </button>
              </div>
              <dialog ref="grantedDialog" class="gh-dialog" aria-labelledby="ghost-title-granted">
                <h4 id="ghost-title-granted">*** ACCESS GRANTED ***</h4>
                <p>虚构浮层，仅演示允许状态，不代表真实权限。</p>
                <button type="button" @click="closeDialog(grantedDialog)">[ ESC / CLOSE ]</button>
              </dialog>
              <dialog
                ref="deniedDialog"
                class="gh-dialog gh-denied"
                aria-labelledby="ghost-title-denied"
              >
                <h4 id="ghost-title-denied">*** ACCESS DENIED ***</h4>
                <p>虚构浮层，仅演示拒绝状态，不代表真实权限。</p>
                <button type="button" @click="closeDialog(deniedDialog)">[ ESC / CLOSE ]</button>
              </dialog>
            </div>
          </template>

          <template v-else>
            <div class="gh-terminal gh-generic">
              <h4>┤ {{ sample.title }} ├</h4>
              <article
                v-for="(item, itemIndex) in previewCards ?? []"
                :key="`${itemIndex}-${item.title}`"
              >
                <strong>{{ item.title }}</strong>
                <p>{{ item.body }}</p>
              </article>
            </div>
          </template>
        </div>

        <p class="gh-sample-note">
          <span>{{ sample.description }}</span>
          <span>依据：{{ sample.basis }}</span>
        </p>
      </article>

      <aside v-if="design.gallery?.motion.description" id="design-motion" class="gh-motion-note">
        <h3>动效也属于设计本身</h3>
        <p>{{ design.gallery.motion.description }}</p>
        <p>
          可重播或暂停；系统启用减少动态效果时直接呈现完整内容。所有文字、元素与插画均为形式示意。
        </p>
      </aside>
    </div>

    <section v-if="design.palette?.length" id="palette" class="gh-reference-data">
      <h2>配色表</h2>
      <div class="gh-palette">
        <article v-for="color in design.palette" :key="color.label">
          <div :style="{ backgroundColor: color.value }" aria-hidden="true" />
          <strong>{{ color.label }}</strong>
          <code>{{ color.value }}</code>
          <span v-if="color.token">{{ color.token }}</span>
        </article>
      </div>
      <p v-if="design.paletteNote">{{ design.paletteNote }}</p>
    </section>

    <section v-if="typography.length" id="typography" class="gh-reference-data">
      <h2>字体层次</h2>
      <div class="gh-typography">
        <article v-for="type in typography" :key="type.label">
          <p>{{ type.label }}</p>
          <pre>{{ type.sample }}</pre>
          <p>{{ type.reason }}</p>
        </article>
      </div>
    </section>
  </section>
</template>

<style scoped src="./RuleDesignHacker.css"></style>
