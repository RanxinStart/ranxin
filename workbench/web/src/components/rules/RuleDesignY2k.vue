<script setup lang="ts">
import type { CSSProperties } from "vue";
import { computed, ref } from "vue";
import type { RuleDesign } from "@/types/rules";

const props = defineProps<{ design: RuleDesign }>();
const paused = ref(false);
const replayKey = ref(0);
const lineIndex = ref(0);
const selectedFile = ref(0);
const y2Mode = ref(false);
const y2Dialog = ref<HTMLDialogElement | null>(null);
const palette = computed(() => props.design.palette ?? []);
const typography = computed(() => props.design.typography ?? []);
const samples = computed(() => props.design.gallery?.samples ?? []);
const color = (token: string, fallback: string) =>
  palette.value.find((entry) => entry.token === token)?.value ?? fallback;
const themeStyle = computed(
  () =>
    ({
      "--y2-void": color("y2-void", "#0a0618"),
      "--y2-ink": color("y2-ink", "#1a0f2e"),
      "--y2-face": color("y2-face", "#e9e4f7"),
      "--y2-pink": color("y2-pink", "#ff2e9a"),
      "--y2-cyan": color("y2-cyan", "#00f0ff"),
      "--y2-lavender": color("y2-lavender", "#b48cff"),
      "--y2-lemon": color("y2-lemon", "#ffe44d"),
      "--y2-fade": `${props.design.gallery?.motion.fadeMs ?? 200}ms`,
    }) as CSSProperties,
);
const lines = [
  ["超天酱", "今天也谢谢你们，一直看着我。"],
  ["超天酱", "喜欢就要一直在线哦。真的，一直。"],
  ["黑粉", "她关掉美颜的样子，只有我一个人见过。"],
];
const files = [
  [
    "NEON_HORIZON.BMP",
    "像素日落的屏幕截图，青紫成为整页的底。",
    "C:\\KANGEL\\SCREEN\\NEON_01.BMP",
    "▦",
  ],
  ["MIX_TAPE_0333.ISO", "混音磁带的光盘镜像，彩虹只转一圈。", "D:\\ARCHIVE\\MIX\\0333.ISO", "◉"],
  ["ANGEL_16COLOR.ICO", "十六色天使图标，低分辨率也很吵。", "C:\\KANGEL\\ICON\\ANGEL_01.ICO", "✦"],
] as const;
const openY2Dialog = () => y2Dialog.value?.showModal();
const closeY2Dialog = () => y2Dialog.value?.close();
</script>

<template>
  <section id="design-preview" class="y2k-gallery" :style="themeStyle">
    <aside id="design-reference" class="y2-reference">
      <p class="y2-kicker">OPTIONAL REFERENCE</p>
      <h2>可选设计参考 · 按需采用</h2>
      <p>{{ design.usage?.summary ?? "按实际内容选择适用的窗口、像素与动效。" }}</p>
    </aside>
    <header class="y2-hero">
      <p class="y2-kicker">{{ design.layout ?? "Y2K DESKTOP" }} / 网络天使</p>
      <h2>{{ design.title }}</h2>
      <p>{{ design.subtitle }}</p>
      <blockquote v-if="design.dialogue">{{ design.dialogue }}</blockquote>
    </header>

    <section v-if="samples.length" aria-labelledby="y2-gallery-title">
      <div class="y2-heading">
        <div>
          <p class="y2-kicker">FIVE FICTIONAL SCENES</p>
          <h2 id="y2-gallery-title">把理念放进不同的画面里</h2>
        </div>
        <div class="y2-actions">
          <button type="button" @click="replayKey++">重播演示</button
          ><button type="button" :aria-pressed="paused" @click="paused = !paused">
            {{ paused ? "继续动效" : "暂停动效" }}
          </button>
        </div>
      </div>
      <nav class="y2-nav" aria-label="设计样张">
        <a v-for="(sample, index) in samples" :key="sample.id" :href="`#design-sample-${sample.id}`"
          >{{ String(index + 1).padStart(2, "0") }}
          · {{ sample.title }}</a
        >
      </nav>
      <div :key="replayKey" class="y2-samples" :class="{ 'motion-paused': paused }">
        <article
          v-for="(sample, index) in samples"
          :id="`design-sample-${sample.id}`"
          :key="sample.id"
          class="y2-sample"
        >
          <header class="y2-sample-head">
            <h3><span>{{ String(index + 1).padStart(2, "0") }}</span>{{ sample.title }}</h3>
            <span>#design-sample-{{ sample.id }}</span>
          </header>
          <div class="y2-stage">
            <template v-if="sample.kind === 'opening'">
              <div class="y2-window y2-boot">
                <div class="y2-titlebar">
                  <span>✦ KANGEL.EXE</span><span aria-hidden="true">_ □ ×</span>
                </div>
                <div class="y2-boot-body">
                  <div>
                    <p class="y2-kicker">RANXIN / Y2K STUDY</p>
                    <b class="y2-pill">電脳天使 × 病娇糖衣</b>
                    <h4><span>超天酱</span><br><em>已上线 ♡</em></h4>
                    <p>可爱是她的第一层防火墙。</p>
                    <a href="#design-sample-dialogue" class="y2-button">进入直播间 →</a>
                  </div>
                  <div class="y2-angel" role="img" aria-label="像素天使角色示意">
                    <span aria-hidden="true">✦</span><b>♡</b>
                  </div>
                </div>
                <div class="y2-statusbar"><span>就绪</span><span>糖分 99%</span></div>
              </div>
            </template>

            <template v-else-if="sample.kind === 'dialogue'">
              <div class="y2-window y2-live">
                <div class="y2-titlebar">
                  <span>▶ LIVE / 超天酱的直播间</span><span>观众 999+</span>
                </div>
                <div class="y2-live-body">
                  <div class="y2-stream" role="img" aria-label="像素网络直播画面示意">
                    <span class="y2-live-badge">● LIVE</span>
                    <div>
                      <b>{{ lines[lineIndex]?.[0] }}</b>
                      <p>{{ lines[lineIndex]?.[1] }}</p>
                    </div>
                  </div>
                  <aside class="y2-chat" aria-label="弹幕列表示意">
                    <header>聊天室 · 999+ 在线</header>
                    <ul>
                      <li><b>S</b> 主播今天也超可爱♡</li>
                      <li><b>K</b> 配色像千禧年壁纸</li>
                      <li><b>M</b> 刚刚是不是看了别人一眼</li>
                      <li><b>A</b> 不要下播好不好</li>
                    </ul>
                  </aside>
                </div>
                <div class="y2-live-bar">
                  <span>观看 12.3 万</span>
                  <fieldset aria-label="台词切换示意">
                    <button
                      v-for="(line, lineNo) in lines"
                      :key="line[1]"
                      type="button"
                      :aria-pressed="lineIndex === lineNo"
                      @click="lineIndex = lineNo"
                    >
                      0{{ lineNo + 1 }}
                    </button>
                  </fieldset>
                </div>
              </div>
            </template>
            <template v-else-if="sample.kind === 'collection'">
              <div class="y2-desk">
                <fieldset class="y2-icons" aria-label="桌面图标示意">
                  <button
                    v-for="(file, fileNo) in files"
                    :key="file[0]"
                    type="button"
                    :aria-pressed="selectedFile === fileNo"
                    @click="selectedFile = fileNo"
                  >
                    <span aria-hidden="true">{{ file[3] }}</span
                    ><b>{{ fileNo === 0 ? "我的屏幕" : fileNo === 1 ? "我的音乐" : "天使图标" }}</b>
                  </button>
                </fieldset>
                <div class="y2-window y2-folder">
                  <div class="y2-titlebar">
                    <span>▣ 我的电脑 — C:\KANGEL</span><span aria-hidden="true">□ ×</span>
                  </div>
                  <div class="y2-folder-body">
                    <div class="y2-preview" role="img" aria-label="当前文件预览">
                      <span aria-hidden="true">{{ files[selectedFile]?.[3] }}</span>
                    </div>
                    <div class="y2-file-meta" aria-live="polite">
                      <b>{{ files[selectedFile]?.[0] }}</b>
                      <p>{{ files[selectedFile]?.[1] }}</p>
                      <code>{{ files[selectedFile]?.[2] }}</code>
                    </div>
                  </div>
                  <div class="y2-statusbar"><span>3 个对象</span><span>256 色</span></div>
                </div>
              </div>
            </template>
            <template v-else-if="sample.kind === 'reading'">
              <div class="y2-window y2-pad">
                <div class="y2-titlebar">
                  <span>▤ readme.txt — 记事本</span><span aria-hidden="true">_ □ ×</span>
                </div>
                <div class="y2-menu" aria-hidden="true">
                  <span>文件</span><span>编辑</span><span>格式</span><span>查看</span
                  ><span>帮助</span>
                </div>
                <article class="y2-pad-text">
                  <p class="y2-kicker">README.TXT / 原创短文</p>
                  <h4>把糖衣剥开，里面还是糖。</h4>
                  <blockquote>可爱是她的第一层防火墙，认真才是第二层。</blockquote>
                  <p>
                    屏幕可以很吵：彩虹标题栏、闪烁的光标、跳个不停的在线人数。可内容变成较长说明时，窗口要安静下来。
                  </p>
                </article>
                <div class="y2-statusbar"><span>Ln 1, Col 1</span><span>UTF-8</span></div>
              </div>
            </template>
            <template v-else>
              <div class="y2-window y2-controls">
                <div class="y2-titlebar">
                  <span>⚙ settings.exe</span><span aria-hidden="true">_ □ ×</span>
                </div>
                <div class="y2-controls-body">
                  <p class="y2-kicker">CONTROLS / 状态示意</p>
                  <h4>可爱，也要按得下去。</h4>
                  <div class="y2-btn-row">
                    <button type="button" class="y2-button">默认</button
                    ><button type="button" class="y2-button y2-selected" aria-pressed="true">
                      选中
                    </button><button type="button" class="y2-button" disabled>不可用</button>
                  </div>
                  <div class="y2-toggle-row">
                    <button type="button" :aria-pressed="y2Mode" @click="y2Mode = !y2Mode">
                      切换病娇模式
                    </button><button type="button" @click="openY2Dialog">打开对话框</button
                    ><span aria-live="polite">当前：{{ y2Mode ? "病娇模式" : "糖衣模式" }}</span>
                  </div>
                </div>
                <div class="y2-statusbar"><span>就绪</span><span>♡ 03:33</span></div>
                <dialog ref="y2Dialog" class="y2-dialog" aria-labelledby="y2-dialog-title">
                  <div class="y2-titlebar">
                    <span>system dialog</span
                    ><button type="button" aria-label="关闭对话框" @click="closeY2Dialog">×</button>
                  </div>
                  <h3 id="y2-dialog-title">要一直在线吗？</h3>
                  <p>关闭窗口不会保存或改变任何业务状态。</p>
                  <button type="button" class="y2-button" @click="closeY2Dialog">稍后再说</button>
                </dialog>
              </div>
            </template>
          </div>
          <p class="y2-description">
            <span>{{ sample.description }}</span><span>依据：{{ sample.basis }}</span>
          </p>
        </article>
      </div>
      <aside v-if="design.gallery?.motion.description" id="design-motion" class="y2-motion">
        <h3>动效也属于设计本身</h3>
        <p>{{ design.gallery.motion.description }}</p>
      </aside>
    </section>
    <section v-if="palette.length" id="palette" class="y2-palette">
      <h2>配色表</h2>
      <div class="y2-palette-grid">
        <article v-for="entry in palette" :key="entry.label">
          <div :style="{ backgroundColor: entry.value }" />
          <strong>{{ entry.label }}</strong><code>{{ entry.value }}</code>
        </article>
      </div>
    </section>
    <section v-if="typography.length" id="typography" class="y2-type">
      <h2>字体层次</h2>
      <div class="y2-type-grid">
        <article v-for="entry in typography" :key="entry.label">
          <p>{{ entry.label }}</p>
          <strong>{{ entry.sample }}</strong><small>{{ entry.reason }}</small>
        </article>
      </div>
    </section>
  </section>
</template>
<style scoped src="./RuleDesignY2k.css"></style>
