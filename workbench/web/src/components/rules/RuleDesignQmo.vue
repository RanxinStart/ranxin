<script setup lang="ts">
import type { CSSProperties } from "vue";
import { computed, ref } from "vue";
import type { RuleDesign } from "@/types/rules";

const props = defineProps<{ design: RuleDesign }>();
const paused = ref(false);
const replayKey = ref(0);
const choiceIndex = ref(0);
const nightMode = ref(false);
const qmoDialog = ref<HTMLDialogElement | null>(null);
const palette = computed(() => props.design.palette ?? []);
const typography = computed(() => props.design.typography ?? []);
const samples = computed(() => props.design.gallery?.samples ?? []);
const color = (token: string, fallback: string) =>
  palette.value.find((entry) => entry.token === token)?.value ?? fallback;
const themeStyle = computed(
  () =>
    ({
      "--qm-cream": color("qm-cream", "#fff6e5"),
      "--qm-ink": color("qm-ink", "#3a2b45"),
      "--qm-straw": color("qm-straw", "#ff7ea8"),
      "--qm-sky": color("qm-sky", "#6fd3ff"),
      "--qm-mint": color("qm-mint", "#7fe3b0"),
      "--qm-lemon": color("qm-lemon", "#ffd75e"),
      "--qm-grape": color("qm-grape", "#a98cff"),
      "--qm-fade": `${props.design.gallery?.motion.fadeMs ?? 200}ms`,
    }) as CSSProperties,
);
const choices = ["当然，现在就去。", "先做完手上的任务吧。", "草莓…其实我更喜欢布丁。"];
const cards = [
  ["NEW", "星光桃子", "限定 · 甜点师", "★★★★★", "straw"],
  ["已获得", "薄荷猫娘", "常驻 · 咖啡店员", "★★★★", "mint"],
  ["已获得", "柠檬学徒", "常驻 · 见习生", "★★★", "lemon"],
] as const;
const openQmoDialog = () => qmoDialog.value?.showModal();
const closeQmoDialog = () => qmoDialog.value?.close();
const toggleNight = (event: Event) => {
  nightMode.value = (event.target as HTMLInputElement).checked;
};
</script>

<template>
  <section
    id="design-preview"
    class="qmo-gallery"
    :style="themeStyle"
    :class="{ 'qmo-night': nightMode }"
  >
    <aside id="design-reference" class="qm-reference">
      <p class="qm-kicker">OPTIONAL REFERENCE</p>
      <h2>可选设计参考 · 按需采用</h2>
      <p>{{ design.usage?.summary ?? "按实际内容选择适用的糖果积木、圆角与反馈。" }}</p>
    </aside>
    <header class="qm-hero">
      <p class="qm-kicker">{{ design.layout ?? "QMO GAME UI" }} / 软糖界面</p>
      <h2>{{ design.title }}</h2>
      <p>{{ design.subtitle }}</p>
      <blockquote v-if="design.dialogue">{{ design.dialogue }}</blockquote>
    </header>

    <section v-if="samples.length" aria-labelledby="qm-gallery-title">
      <div class="qm-heading">
        <div>
          <p class="qm-kicker">FIVE FICTIONAL SCENES</p>
          <h2 id="qm-gallery-title">把理念放进不同的画面里</h2>
        </div>
        <div class="qm-actions">
          <button type="button" @click="replayKey++">重播演示</button
          ><button type="button" :aria-pressed="paused" @click="paused = !paused">
            {{ paused ? "继续动效" : "暂停动效" }}
          </button>
        </div>
      </div>
      <nav class="qm-nav" aria-label="设计样张">
        <a v-for="(sample, index) in samples" :key="sample.id" :href="`#design-sample-${sample.id}`"
          >{{ String(index + 1).padStart(2, "0") }}
          · {{ sample.title }}</a
        >
      </nav>
      <div :key="replayKey" class="qm-samples" :class="{ 'motion-paused': paused }">
        <article
          v-for="(sample, index) in samples"
          :id="`design-sample-${sample.id}`"
          :key="sample.id"
          class="qm-sample"
        >
          <header class="qm-sample-head">
            <h3><span>{{ String(index + 1).padStart(2, "0") }}</span>{{ sample.title }}</h3>
            <span>#design-sample-{{ sample.id }}</span>
          </header>
          <div class="qm-stage">
            <template v-if="sample.kind === 'opening'">
              <div class="qm-home">
                <div class="qm-hud">
                  <span>♢ 1280</span><span>♥ 5</span><b>Lv.12 · 糖果见习生</b>
                </div>
                <div class="qm-home-copy">
                  <p class="qm-kicker">RANXIN / QMO STUDY</p>
                  <h4>糖果小镇<br><em>今日营业中</em></h4>
                  <p>把任务做成贴纸，把成长画成一颗会弹的糖。</p>
                  <a class="qm-button qm-main" href="#design-sample-dialogue">开始养成 →</a>
                </div>
                <div class="qm-mascot" role="img" aria-label="原创 Q 版角色示意">
                  <span aria-hidden="true">✦</span><b>♡</b><small>今天也要一起完成委托！</small>
                </div>
                <fieldset class="qm-dock" aria-label="主界面入口示意">
                  <span>✦<b>任务</b></span><span>♥<b>好感</b></span><span>▤<b>图鉴</b></span
                  ><span>⚙<b>设置</b></span>
                </fieldset>
              </div>
            </template>

            <template v-else-if="sample.kind === 'dialogue'">
              <div class="qm-talk">
                <aside class="qm-portrait">
                  <span aria-hidden="true">♡♡♡♡♡</span>
                  <div role="img" aria-label="桃子角色头像示意">桃</div>
                  <b>桃子 · 甜点部</b>
                </aside>
                <div class="qm-talk-main">
                  <div class="qm-bubble">
                    <b>桃子</b>
                    <p>今天的委托…可以陪我去买草莓吗？只、只有一个人的话，会有点紧张。</p>
                    <span aria-hidden="true">好感 +3</span>
                  </div>
                  <fieldset class="qm-choices" aria-label="对话选项示意">
                    <button
                      v-for="(choice, choiceNo) in choices"
                      :key="choice"
                      type="button"
                      :aria-pressed="choiceIndex === choiceNo"
                      @click="choiceIndex = choiceNo"
                    >
                      {{ choice }}
                    </button>
                  </fieldset>
                  <p class="qm-choice-result" aria-live="polite">
                    示意回应：{{ choices[choiceIndex] }}
                  </p>
                  <div class="qm-affection">
                    <span>好感度</span>
                    <div aria-hidden="true"><i /></div>
                    <b>68 / 100</b>
                  </div>
                </div>
              </div>
            </template>
            <template v-else-if="sample.kind === 'collection'">
              <div class="qm-gacha">
                <header>
                  <span class="qm-tab-on">限定卡池</span><span>图鉴</span><b>保底 72 / 90</b>
                </header>
                <div class="qm-card-grid">
                  <article
                    v-for="card in cards"
                    :key="card[1]"
                    class="qm-card"
                    :class="`qm-card-${card[4]}`"
                  >
                    <div><span>{{ card[0] }}</span><b>{{ card[3] }}</b></div>
                    <div class="qm-card-face" role="img" aria-label="虚构角色卡面">
                      <i aria-hidden="true">♡</i>
                    </div>
                    <h5>{{ card[1] }}</h5>
                    <p>{{ card[2] }}</p>
                  </article>
                  <article class="qm-card qm-card-lock">
                    <div><span>未解锁</span></div>
                    <div class="qm-card-face"><i aria-hidden="true">?</i></div>
                    <h5>？？？</h5>
                    <p>图鉴待解锁</p>
                  </article>
                </div>
                <aside class="qm-pull">
                  <p class="qm-kicker">PULL / 祈愿示意</p>
                  <h4>本次十连</h4>
                  <p>1 张 SSR · 3 张 SR · 6 张 R（虚构结果）</p>
                  <details>
                    <summary>查看十连结果</summary>
                    <p>仅展示静态结果，不消耗资源。</p>
                  </details>
                  <button type="button" class="qm-button qm-main" disabled>
                    十连祈愿 · 10 星屑
                  </button>
                </aside>
              </div>
            </template>
            <template v-else-if="sample.kind === 'reading'">
              <div class="qm-story">
                <header><span class="qm-tab-on">第三章</span><span>阅读进度 03 / 12</span></header>
                <article>
                  <p class="qm-kicker">STORY LOG / 旅行手账</p>
                  <h4>把今天，装进一颗糖里。</h4>
                  <blockquote>“任务完成以后，小镇会亮起一排小灯。”</blockquote>
                  <p>
                    奶油色的路一直铺到镇口。桃子把委托单折成四折，塞进围裙口袋，又偷偷在背面画了一颗歪掉的星星。
                  </p>
                  <p>进度条负责告诉玩家走到哪里，手账负责提醒为什么出发。</p>
                </article>
                <aside aria-hidden="true">
                  <b>KEEP<br>GOING</b><span>♥</span>
                </aside>
              </div>
            </template>
            <template v-else>
              <div class="qm-controls">
                <main>
                  <p class="qm-kicker">CONTROLS / 状态示意</p>
                  <h4>软糖也会回应手指。</h4>
                  <div class="qm-btn-row">
                    <button type="button" class="qm-button">默认状态</button
                    ><button type="button" class="qm-button qm-main" aria-pressed="true">
                      当前选中
                    </button><button type="button" class="qm-button" disabled>不可用</button>
                  </div>
                  <div class="qm-segments" role="radiogroup" aria-label="视图切换示意">
                    <label><input type="radio" name="qm-view">卡片</label
                    ><label><input type="radio" name="qm-view" checked>列表</label
                    ><label><input type="radio" name="qm-view">手账</label>
                  </div>
                  <label class="qm-switch"
                    ><input
                      type="checkbox"
                      :checked="nightMode"
                      @change="toggleNight"
                    >夜间灯光</label
                  >
                  <button type="button" class="qm-button qm-ghost" @click="openQmoDialog">
                    打开确认浮层
                  </button>
                </main>
                <aside role="img" aria-label="虚构角色头像示意">
                  ♡<b>HOVER / PRESSED / DISABLED</b>
                </aside>
                <dialog ref="qmoDialog" class="qm-dialog" aria-labelledby="qm-dialog-title">
                  <span>CONFIRM / 示意浮层</span>
                  <h3 id="qm-dialog-title">要现在出发吗？</h3>
                  <p>确认不会保存内容，也不会消耗资源。</p>
                  <div>
                    <button type="button" class="qm-button qm-ghost" @click="closeQmoDialog">
                      再想想
                    </button><button
                      type="button"
                      class="qm-button qm-main"
                      @click="closeQmoDialog"
                    >
                      现在出发
                    </button>
                  </div>
                </dialog>
              </div>
            </template>
          </div>
          <p class="qm-description">
            <span>{{ sample.description }}</span><span>依据：{{ sample.basis }}</span>
          </p>
        </article>
      </div>
      <aside v-if="design.gallery?.motion.description" id="design-motion" class="qm-motion">
        <h3>动效也属于设计本身</h3>
        <p>{{ design.gallery.motion.description }}</p>
      </aside>
    </section>
    <section v-if="palette.length" id="palette" class="qm-palette">
      <h2>配色表</h2>
      <div class="qm-palette-grid">
        <article v-for="entry in palette" :key="entry.label">
          <div :style="{ backgroundColor: entry.value }" />
          <strong>{{ entry.label }}</strong><code>{{ entry.value }}</code>
        </article>
      </div>
    </section>
    <section v-if="typography.length" id="typography" class="qm-type">
      <h2>字体层次</h2>
      <div class="qm-type-grid">
        <article v-for="entry in typography" :key="entry.label">
          <p>{{ entry.label }}</p>
          <strong>{{ entry.sample }}</strong><small>{{ entry.reason }}</small>
        </article>
      </div>
    </section>
  </section>
</template>
<style scoped src="./RuleDesignQmo.css"></style>
