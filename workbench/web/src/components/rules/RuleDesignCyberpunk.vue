<script setup lang="ts">
import type { CSSProperties } from "vue";
import { computed, ref } from "vue";
import type { RuleDesign } from "@/types/rules";

const props = defineProps<{ design: RuleDesign }>();
const paused = ref(false);
const selected = ref(false);
const replayKey = ref(0);
const samples = computed(() => props.design.gallery?.samples ?? []);
const palette = computed(() => props.design.palette ?? []);
const typography = computed(() => props.design.typography ?? []);
const color = (token: string, fallback: string) =>
  palette.value.find((entry) => entry.token === token)?.value ?? fallback;
const themeStyle = computed(
  () =>
    ({
      "--cy-bg": color("--bg-deep", "#0a0a0f"),
      "--cy-surface": color("--bg-surface", "#111118"),
      "--cy-elevated": color("--bg-elevated", "#1a1a24"),
      "--cy-cyan": color("--neon-cyan", "#00f0ff"),
      "--cy-magenta": color("--neon-magenta", "#ff2d95"),
      "--cy-ink": color("--text-primary", "#e0e0e0"),
      "--cy-muted":
        palette.value.find((entry) => entry.label.includes("必要说明"))?.value ?? "#a3a3b8",
      "--cy-glitch": `${props.design.gallery?.motion.glitchMs ?? 3000}ms`,
      "--cy-pulse": `${props.design.gallery?.motion.pulseMs ?? 3000}ms`,
      "--cy-transition": `${props.design.gallery?.motion.transitionMs ?? 180}ms`,
    }) as CSSProperties,
);
const toggleSelected = () => {
  selected.value = !selected.value;
};
</script>

<template>
  <section id="design-preview" class="cyber-gallery" :style="themeStyle">
    <aside id="design-reference" class="cy-reference">
      <p class="cy-kicker">OPTIONAL REFERENCE</p>
      <h2>可选设计参考 · 按需采用</h2>
      <p>{{ design.usage?.summary ?? "按实际内容选择适用的构图、组件与动效。" }}</p>
    </aside>
    <header class="cy-hero">
      <p class="cy-kicker">HIGH TECH / LOW LIFE · 设计样张</p>
      <h2>{{ design.title }}</h2>
      <p>{{ design.subtitle }}</p>
      <blockquote v-if="design.dialogue">{{ design.dialogue }}</blockquote>
      <p v-if="design.caption">{{ design.caption }}</p>
    </header>

    <section v-if="samples.length" class="cy-gallery" aria-labelledby="cy-gallery-title">
      <div class="cy-gallery-heading">
        <div>
          <p class="cy-kicker">FIVE FICTIONAL SCENES</p>
          <h2 id="cy-gallery-title">把理念放进不同的画面里</h2>
        </div>
        <div class="cy-actions">
          <button type="button" class="cy-button" @click="replayKey++">重播演示</button>
          <button type="button" class="cy-button" :aria-pressed="paused" @click="paused = !paused">
            {{ paused ? "继续动效" : "暂停动效" }}
          </button>
        </div>
      </div>
      <nav class="cy-nav" aria-label="设计样张">
        <a
          v-for="(sample, index) in samples"
          :key="sample.id"
          :href="`#design-sample-${sample.id}`"
        >
          {{ String(index + 1).padStart(2, "0") }}
          · {{ sample.title }}
        </a>
      </nav>

      <div :key="replayKey" class="cy-samples" :class="{ 'motion-paused': paused }">
        <article
          v-for="sample in samples"
          :id="`design-sample-${sample.id}`"
          :key="sample.id"
          class="cy-sample"
        >
          <header class="cy-sample-heading">
            <h3>{{ sample.title }}</h3>
            <span>#design-sample-{{ sample.id }}</span>
          </header>
          <div class="cy-stage">
            <div class="cy-meta">
              <span>RANXIN / CYBERPUNK STUDY</span><span>虚构示意 · 无实时数据</span>
            </div>
            <div v-if="sample.kind === 'opening'" class="cy-opening">
              <div class="cy-city" aria-hidden="true"><i /><i /><i /><i /><i /></div>
              <div class="cy-copy">
                <p class="cy-kicker">HIGH TECH / LOW LIFE</p>
                <h4 class="cy-glitch" :data-text="design.title">{{ design.title }}</h4>
                <p>精密的光，穿过破旧的城市。<br>让技术与磨损，在同一画面相遇。</p>
                <a class="cy-button" href="#design-sample-hud">查看 HUD 样张 ↗</a>
              </div>
              <span class="cy-stamp">雨夜 / 光带 / 垂直轮廓<br>CSS 城市构图示意</span>
            </div>
            <div v-else-if="sample.kind === 'hud'" class="cy-hud">
              <div class="cy-portrait" role="img" aria-label="抽象人物头像占位">
                <span aria-hidden="true">NX</span><small>AVATAR / 示意</small>
              </div>
              <div>
                <p class="cy-kicker">PERSONNEL FILE / 虚构角色</p>
                <h4>无名信使</h4>
                <dl class="cy-readouts">
                  <div>
                    <dt>ID</dt>
                    <dd>NX-7742</dd>
                  </div>
                  <div>
                    <dt>STATUS</dt>
                    <dd><i class="cy-pulse" aria-hidden="true" /> ONLINE · 示意</dd>
                  </div>
                  <div>
                    <dt>HR / 示例心率</dt>
                    <dd>87 BPM</dd>
                  </div>
                </dl>
                <p class="cy-muted">字段只演示读数层次，不代表产品需要采集这些信息。</p>
              </div>
              <div class="cy-barcode" aria-hidden="true" />
            </div>
            <div v-else-if="sample.kind === 'terminal'" class="cy-terminal">
              <header>
                <p class="cy-kicker">UNDERGROUND / 频段排版示意</p>
                <h4>地下信号索引</h4>
                <p class="cy-muted">数据行使用同一列宽；状态用文字表达。</p>
              </header>
              <table>
                <caption>
                  虚构频段示意
                </caption>
                <thead>
                  <tr>
                    <th>编号</th>
                    <th>名称</th>
                    <th>信号</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>01</td>
                    <td>雨巷回声</td>
                    <td>接收中</td>
                  </tr>
                  <tr>
                    <td>02</td>
                    <td>旧城中继</td>
                    <td>静默</td>
                  </tr>
                  <tr>
                    <td>03</td>
                    <td>边缘电台</td>
                    <td>待监听</td>
                  </tr>
                </tbody>
              </table>
              <footer>LOCAL ARCHIVE // 静态形式示意</footer>
            </div>
            <div v-else-if="sample.kind === 'reading'" class="cy-reading">
              <aside>FIELD NOTES<br><strong>04</strong>数据废墟 / 虚构短文</aside>
              <article>
                <p class="cy-kicker">城市切片 / 阅读排版</p>
                <h4>当屏幕熄灭之后</h4>
                <p>雨水沿着裸露的线缆落下。街角的广告只剩一半光亮，仍然照着回家的人。</p>
                <p>
                  这里的技术精密而陈旧，新的界面覆盖在旧的城市上。霓虹负责指引视线，正文保留自己的呼吸。
                </p>
                <blockquote>光是信息；暗处也应当清楚可读。</blockquote>
                <details>
                  <summary>展开纹理使用说明</summary>
                  <p>扫描线与磨损放在低权重层。正文区域保持稳定底色，装饰不遮挡阅读。</p>
                </details>
              </article>
            </div>
            <div v-else-if="sample.kind === 'states'" class="cy-states">
              <div>
                <p class="cy-kicker">INTERFACE / 状态示意</p>
                <h4>边界，就是反馈</h4>
                <p>键盘 Tab 可查看焦点。悬停与按下只影响当前控件。</p>
              </div>
              <div class="cy-controls">
                <a class="cy-button" href="#palette">默认 / 查看色板</a>
                <button
                  type="button"
                  class="cy-button"
                  :aria-pressed="selected"
                  @click="toggleSelected"
                >
                  切换强调状态
                </button>
                <button type="button" class="cy-button" disabled>不可用 · 示意</button>
                <p aria-live="polite">当前呈现：{{ selected ? "强调状态" : "默认状态" }}</p>
              </div>
            </div>
          </div>
          <p class="cy-description">
            <span>{{ sample.description }}</span><span>依据：{{ sample.basis }}</span>
          </p>
        </article>
      </div>
      <aside v-if="design.gallery?.motion.description" id="design-motion" class="cy-motion">
        <h3>动效也属于设计本身</h3>
        <p>{{ design.gallery.motion.description }}</p>
        <p class="cy-muted">样张动效只影响展示，不改变规则或业务数据。</p>
      </aside>
    </section>

    <section v-if="palette.length" id="palette" class="cy-palette">
      <h2>配色表</h2>
      <div class="cy-palette-grid">
        <article v-for="entry in palette" :key="entry.label">
          <div :style="{ backgroundColor: entry.value }" aria-hidden="true" />
          <strong>{{ entry.label }}</strong><code>{{ entry.value }}</code>
        </article>
      </div>
      <p v-if="design.paletteNote" class="cy-muted">{{ design.paletteNote }}</p>
    </section>
    <section v-if="typography.length" id="typography" class="cy-typography">
      <h2>字体层次</h2>
      <div class="cy-type-grid">
        <article v-for="entry in typography" :key="entry.label">
          <p class="cy-muted">{{ entry.label }}</p>
          <p class="cy-type-sample" :class="`type-${entry.role}`">{{ entry.sample }}</p>
          <p class="cy-muted">{{ entry.reason }}</p>
        </article>
      </div>
    </section>
  </section>
</template>

<style scoped>
.cyber-gallery {
  overflow: hidden;
  padding: clamp(1rem, 4vw, 2rem);
  background: var(--cy-bg);
  color: var(--cy-ink);
  font-family: Consolas, "Microsoft YaHei", monospace;
}
.cyber-gallery h2,
.cyber-gallery h3,
.cyber-gallery h4 {
  margin: 0;
  color: var(--cy-ink);
}
.cyber-gallery p {
  line-height: 1.9;
}
.cy-kicker {
  color: var(--cy-cyan);
  font-size: 0.7rem;
  letter-spacing: 0.12em;
}
.cy-muted,
.cy-description,
.cy-sample-heading span {
  color: var(--cy-muted);
}
.cy-reference,
.cy-motion {
  margin-bottom: 1.5rem;
  padding: 1rem;
  border-left: 3px solid var(--cy-cyan);
  background: var(--cy-surface);
}
.cy-hero {
  position: relative;
  padding: clamp(1.5rem, 6vw, 3.5rem);
  border: 1px solid #00f0ff66;
  background: radial-gradient(ellipse at 85% 90%, #ff2d951c, transparent 55%), var(--cy-surface);
}
.cy-hero h2 {
  margin: 1rem 0;
  font-size: clamp(2rem, 7vw, 4rem);
}
.cy-hero blockquote,
.cy-reading blockquote {
  border-left: 2px solid var(--cy-cyan);
  padding: 0.5rem 1rem;
  color: var(--cy-cyan);
}
.cy-gallery,
.cy-palette,
.cy-typography {
  margin-top: 2rem;
  scroll-margin-top: 1rem;
}
.cy-gallery-heading,
.cy-sample-heading,
.cy-description {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: 0.75rem;
}
.cy-gallery-heading h2,
.cy-palette h2,
.cy-typography h2 {
  font-size: 1.2rem;
}
.cy-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.cy-nav {
  display: flex;
  gap: 0.5rem;
  overflow-x: auto;
  padding: 0.75rem 0;
}
.cy-nav a {
  flex: none;
  padding: 0.45rem 0.7rem;
  border: 1px solid #ffffff30;
  color: var(--cy-cyan);
  font-size: 0.75rem;
}
.cy-samples {
  display: grid;
  gap: 1.5rem;
}
.cy-sample {
  scroll-margin-top: 1rem;
}
.cy-sample-heading {
  margin-bottom: 0.6rem;
}
.cy-sample-heading h3 {
  font-size: 1.1rem;
}
.cy-sample-heading span {
  font-size: 0.65rem;
}
.cy-stage {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  border: 1px solid #00f0ff66;
  background: var(--cy-bg);
  color: var(--cy-ink);
}
.cy-stage::after {
  position: absolute;
  z-index: 2;
  inset: 0;
  pointer-events: none;
  content: "";
  background: repeating-linear-gradient(0deg, #00000018 0 1px, transparent 1px 4px);
}
.cy-meta {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.9rem 1.25rem;
  border-bottom: 1px solid #ffffff20;
  color: var(--cy-muted);
  font-size: 0.65rem;
}
.cy-opening {
  position: relative;
  min-height: 24rem;
  padding: clamp(2rem, 6vw, 3.5rem);
  background: radial-gradient(ellipse at 85% 90%, #ff2d951c, transparent 55%);
}
.cy-copy {
  position: relative;
  z-index: 1;
  max-width: 65%;
}
.cy-copy h4 {
  margin: 1rem 0;
  font-size: clamp(2.2rem, 7vw, 4rem);
}
.cy-city {
  position: absolute;
  right: 4%;
  bottom: 15%;
  display: flex;
  width: 45%;
  height: 75%;
  align-items: flex-end;
  gap: 10px;
  opacity: 0.7;
  transform: skewY(-7deg);
}
.cy-city i {
  flex: 1;
  height: 66%;
  border-top: 2px solid var(--cy-cyan);
  background:
    repeating-linear-gradient(0deg, transparent 0 19px, #00f0ff33 20px 21px), var(--cy-surface);
}
.cy-city i:nth-child(2) {
  height: 88%;
  border-color: var(--cy-magenta);
}
.cy-city i:nth-child(3) {
  height: 55%;
}
.cy-city i:nth-child(4) {
  height: 100%;
  border-color: var(--cy-magenta);
}
.cy-city i:nth-child(5) {
  height: 76%;
}
.cy-stamp {
  position: absolute;
  right: 1.5rem;
  bottom: 1.5rem;
  color: var(--cy-muted);
  font-size: 0.65rem;
}
.cy-glitch {
  position: relative;
}
.cy-glitch::after {
  position: absolute;
  inset: 0;
  content: attr(data-text);
  color: var(--cy-magenta);
  clip-path: inset(45% 0 48%);
  animation: cy-glitch var(--cy-glitch) infinite;
}
.cy-button {
  display: inline-block;
  padding: 0.65rem 0.9rem;
  border: 1px solid var(--cy-cyan);
  background: var(--cy-surface);
  color: var(--cy-cyan);
  font: inherit;
  font-size: 0.75rem;
  text-decoration: none;
  cursor: pointer;
  transition:
    background var(--cy-transition),
    transform var(--cy-transition);
}
.cy-button:hover:not(:disabled) {
  background: #00f0ff15;
}
.cy-button:active:not(:disabled) {
  transform: translateY(2px);
}
.cyber-gallery :focus-visible {
  outline: 3px solid var(--cy-magenta);
  outline-offset: 4px;
}
.cy-button[aria-pressed="true"] {
  border-color: var(--cy-magenta);
  color: var(--cy-magenta);
}
.cy-button:disabled {
  color: var(--cy-muted);
  cursor: default;
}
.cy-hud {
  display: grid;
  grid-template-columns: 190px minmax(0, 1fr);
  gap: 2rem;
  padding: 2rem;
}
.cy-portrait {
  display: grid;
  min-height: 14rem;
  place-content: center;
  text-align: center;
  clip-path: polygon(0 0, 85% 0, 100% 12%, 100% 100%, 12% 100%, 0 90%);
  border: 1px solid var(--cy-cyan);
  background:
    radial-gradient(circle at 50% 36%, #00f0ff33 0 20%, transparent 21%), var(--cy-surface);
}
.cy-portrait span {
  font-size: 4rem;
  text-shadow:
    3px 0 var(--cy-magenta),
    -3px 0 var(--cy-cyan);
}
.cy-portrait small {
  color: var(--cy-muted);
  font-size: 0.65rem;
}
.cy-readouts {
  font-size: 0.75rem;
}
.cy-readouts div {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.75rem 0;
  border-bottom: 1px solid #ffffff18;
}
.cy-readouts dt {
  color: var(--cy-muted);
}
.cy-readouts dd {
  margin: 0;
  color: var(--cy-cyan);
  text-align: right;
}
.cy-pulse {
  display: inline-block;
  width: 6px;
  height: 6px;
  margin-right: 0.5rem;
  background: var(--cy-cyan);
  animation: cy-pulse var(--cy-pulse) infinite;
}
.cy-barcode {
  grid-column: 1 / -1;
  width: 10rem;
  height: 1rem;
  margin-left: 2rem;
  background: repeating-linear-gradient(
    90deg,
    #00f0ff66 0 2px,
    transparent 2px 5px,
    #00f0ff66 5px 6px,
    transparent 6px 10px
  );
}
.cy-terminal {
  padding: 2rem;
}
.cy-terminal header {
  padding-left: 1rem;
  border-left: 3px solid var(--cy-magenta);
}
.cy-terminal table {
  width: 100%;
  margin: 1.5rem 0;
  border-collapse: collapse;
  font-size: 0.8rem;
  text-align: left;
}
.cy-terminal caption {
  color: var(--cy-muted);
  text-align: left;
}
.cy-terminal th,
.cy-terminal td {
  padding: 0.8rem 0.5rem;
  border-bottom: 1px solid #ffffff20;
}
.cy-terminal th {
  color: var(--cy-muted);
  font-size: 0.7rem;
  font-weight: 400;
}
.cy-terminal td:last-child,
.cy-terminal th:last-child {
  text-align: right;
}
.cy-terminal td:last-child {
  color: var(--cy-cyan);
}
.cy-terminal footer {
  color: var(--cy-muted);
  font-size: 0.65rem;
}
.cy-palette-grid strong,
.cy-palette-grid code {
  display: block;
  font-size: 0.7rem;
}
.cy-palette-grid code {
  color: var(--cy-muted);
}
.cy-reading {
  display: grid;
  grid-template-columns: 145px minmax(0, 1fr);
  gap: 2rem;
  padding: 2rem;
}
.cy-reading aside {
  color: var(--cy-muted);
  font-size: 0.65rem;
}
.cy-reading aside strong {
  display: block;
  color: var(--cy-magenta);
  font-size: 4rem;
  font-weight: 400;
}
.cy-reading article {
  max-width: 60ch;
  background: var(--cy-bg);
}
.cy-reading article > p:not(.cy-kicker) {
  line-height: 2;
}
.cy-reading details {
  padding: 1rem;
  border: 1px solid #ffffff25;
  color: var(--cy-muted);
  font-size: 0.75rem;
}
.cy-reading summary {
  color: var(--cy-cyan);
  cursor: pointer;
}
.cy-states {
  display: grid;
  grid-template-columns: 1.2fr 1fr;
  gap: 2rem;
  padding: 2rem;
}
.cy-controls {
  display: grid;
  align-content: start;
  gap: 0.75rem;
}
.cy-controls p {
  margin: 0;
  color: var(--cy-muted);
  font-size: 0.75rem;
}
.cy-palette-grid,
.cy-type-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
  gap: 0.75rem;
  margin-top: 0.75rem;
}
.cy-palette-grid article,
.cy-type-grid article {
  padding: 1rem;
  border: 1px solid #ffffff25;
  background: var(--cy-surface);
}
.cy-palette-grid article > div {
  height: 3.5rem;
  margin: -1rem -1rem 0.75rem;
}
.cy-type-sample {
  font-size: 1.1rem;
}
.type-mono {
  font-family: Consolas, monospace;
}
.type-serif {
  font-family: Georgia, serif;
}
.cyber-gallery .motion-paused *,
.cyber-gallery .motion-paused *::before,
.cyber-gallery .motion-paused *::after {
  animation-play-state: paused;
}
@keyframes cy-glitch {
  0%,
  88%,
  100% {
    opacity: 0;
  }
  90% {
    transform: translate(-2px);
    opacity: 0.8;
  }
  93% {
    transform: translate(2px);
    opacity: 0.8;
  }
  96% {
    opacity: 0.5;
  }
}
@keyframes cy-pulse {
  0%,
  100% {
    opacity: 0.45;
  }
  50% {
    opacity: 1;
    box-shadow: 0 0 9px #00f0ff88;
  }
}
@media (prefers-reduced-motion: reduce) {
  .cyber-gallery .cy-glitch::after,
  .cyber-gallery .cy-pulse,
  .cyber-gallery .cy-button {
    animation: none;
    transition: none;
  }
}
@media (max-width: 650px) {
  .cy-opening {
    min-height: 25rem;
  }
  .cy-copy {
    max-width: 100%;
  }
  .cy-city {
    width: 65%;
    opacity: 0.22;
  }
  .cy-stamp {
    right: 1rem;
    bottom: 1rem;
  }
  .cy-hud,
  .cy-reading,
  .cy-states {
    grid-template-columns: 1fr;
    gap: 1.5rem;
    padding: 1.5rem;
  }
  .cy-portrait {
    max-width: 13rem;
    min-height: 13rem;
  }
  .cy-barcode {
    grid-column: 1;
  }
  .cy-terminal {
    padding: 1.5rem;
  }
}
</style>
