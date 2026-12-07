<script setup lang="ts">
import { computed, ref } from "vue";
import type { RuleDesign } from "@/types/rules";

defineProps<{ design: RuleDesign }>();
const firstPhoto = {
  id: "night",
  title: "天台晚风",
  alt: "原创天台、电线与月亮图形",
  caption: "01 / 天台晚风 · 原创 SVG 图形",
};
const photos = [
  firstPhoto,
  {
    id: "sunset",
    title: "散场之后",
    alt: "原创球鞋与散场后的街道图形",
    caption: "02 / 散场之后 · 原创 SVG 图形",
  },
  {
    id: "rain",
    title: "没寄出的歌",
    alt: "原创磁带图形，非真实照片",
    caption: "03 / 没寄出的歌 · 原创 SVG 图形",
  },
];
const selectedPhoto = ref("night");
const activePhoto = computed(
  () => photos.find(({ id }) => id === selectedPhoto.value) ?? firstPhoto,
);
const paused = ref(false);
const playerActive = ref(false);
const replayKey = ref(0);
const messageDialog = ref<HTMLDialogElement | null>(null);

const scenes: Record<string, string> = {
  opening:
    "莪の青春，卟落幕!!¦我的青春，不落幕。¦原创斜刘海人物剪影与羽翼拼贴¦ゞ這裡、只屬於莪﹏~ゞ夜未央、星卟眠 · 虚构昵称~╰つ 我的世界 / 我自己装扮~别把莪，写成标准答案。把没说完的倔强，贴满这一页。¦THIS IS MY SPACE. MY RULES. / 青春很吵，莪不静音。¦原创剪影 · 虚构昵称 · 2008 FOREVER",
  diary:
    "今天的莪，禁止定义。¦PRIVATE MOOD / 不接受标准答案 · JUN 21（虚构日历）¦撕纸日志、原创磁带贴和叠放黑便签¦ゞ心情、置顶﹏~有些话，只想写在这里。耳机线缠成一团，今天的心事也是。~不想解释，不想删掉。就让这一页，替我记住。~把心情翻到 B 面。原创磁带图形 · 无音频~不是每一种沉默，都需要被写成答案。¦— 写给不肯认输的自己 / DON’T LABEL ME.¦01 / 有点倔强　·　02 / 不想解释",
  album:
    "不是游客照，是咱的证据。¦CONTACT SHEET / ROLL 08 · 咱の独家记忆¦原创相册图形¦底片主视窗、边孔与三格选片条。天台、电线、球鞋与磁带均为原创图形；不代表真实照片或历史资料。~╰つ 底片会旧，记忆不会。¦¦08-A / SELECTED",
  reading:
    "有些话，没写进个性签名。¦TO / 明天的自己 · ゞ这次、只说给你听﹏¦齿边信封头、邮票与侧边私印¦亲爱的，明天的我：~今天把空间装得很吵。银色的翅膀、粉色的字，还有一句谁也不许改掉的签名，都替我站在了最前面。~可真正想说的话，还是留在这里。放学后的天台吹着风，耳机里那一段旋律，刚好陪我走完最后一条街。~如果明天你又觉得自己不够好，请记得：今天的我虽然有一点别扭，也有一点倔强，却还是认真地走到了这里。~不必急着变成别人口中的样子。把想说的话写完，把喜欢的东西留下，再抬头看看窗外。~ゞ夜未央、星卟眠 · 原创署名 · 完整静态短文¦世界可以很大，这一页，先留给自己。¦折好这页心事。",
  states:
    "来都来了，留下你的名字。¦MY MUSIC BOX / 2008 · 情绪扩音器 · GUESTBOOK / 虚构签名楼¦双喇叭音乐控制台外观和静态虚构访客签名¦播放器外观示意 / 无音频。静态频谱不是实时音量或播放进度。~ゞ纸飞机、 · 虚构访客 · 01 楼~星星留在天上，脚印留在这里。咱的友情，卟掉线。~♡ 路过你的世界，留一整排星光。~主人回复 / 静态示意：收到，星光给你留着。明天见！¦亲爱的，明天见！¦本地预览不发送、不保存",
};
const sceneText = (kind: string) => (scenes[kind] ?? "").split("¦");
const sceneLines = (kind: string) => sceneText(kind)[3]?.split("~") ?? [];
function replay() {
  replayKey.value++;
}
</script>

<template>
  <section
    id="design-preview"
    class="qzone-gallery space-y-5 rounded-lg border-4 border-double border-[#d8d1dd] bg-[radial-gradient(ellipse_at_top,#48224c,#100913_65%)] p-4 font-[Tahoma] text-[#fff1fa] sm:p-7"
    :class="paused ? '[&_.qz-stars]:animate-none' : ''"
  >
    <aside id="design-reference" class="border-l-4 border-[#ff64d8] bg-[#180d1c] p-4">
      <p class="font-mono text-[10px] tracking-widest text-[#91edff]">OPTIONAL REFERENCE</p>
      <h2 class="font-bold">可选设计参考 · 按需采用</h2>
      <p class="text-sm">
        {{ design.usage?.summary ?? "按实际页面内容选择适用的构图、组件与动效。" }}
      </p>
    </aside>
    <header class="border-4 border-double border-[#d8d1dd] bg-[#180d1c] p-5 sm:p-9">
      <p class="font-mono text-xs text-[#91edff]">{{ design.layout ?? "QZONE 2008" }} / 设计样张</p>
      <h2 class="my-3 text-4xl font-black text-[#ff64d8] sm:text-6xl">{{ design.title }}</h2>
      <p>{{ design.subtitle }}</p>
      <blockquote v-if="design.dialogue" class="mt-4 border-l-2 border-[#ff64d8] pl-3">
        {{ design.dialogue }}
      </blockquote>
      <p v-if="design.caption" class="mt-4 text-xs">{{ design.caption }}</p>
    </header>
    <div v-if="design.gallery?.samples.length">
      <header class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="font-mono text-xs text-[#91edff]">FIVE SCENES / 五种画面</p>
          <h2 class="text-xl font-bold">把理念放进不同的画面里</h2>
        </div>
        <div class="flex gap-2">
          <button type="button" class="qz-button" @click="replay">重播演示</button
          ><button type="button" class="qz-button" :aria-pressed="paused" @click="paused = !paused">
            {{ paused ? "继续动效" : "暂停动效" }}
          </button>
        </div>
      </header>
      <nav class="my-4 flex gap-2 overflow-x-auto pb-2" aria-label="设计样张">
        <a
          v-for="(sample, index) in design.gallery.samples"
          :key="sample.id"
          :href="`#design-sample-${sample.id}`"
          class="shrink-0 border border-[#9677a0] bg-[#180d1c] px-3 py-1 text-xs"
          >{{ String(index + 1).padStart(2, "0") }}
          · {{ sample.title }}</a
        >
      </nav>
      <div
        :key="replayKey"
        class="animate-[qz-enter_420ms_ease-out_both] space-y-5 motion-reduce:animate-none"
      >
        <article
          v-for="(sample, index) in design.gallery.samples"
          :id="`design-sample-${sample.id}`"
          :key="sample.id"
          class="scroll-mt-5"
        >
          <header class="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h3 class="text-lg font-bold">
              <span class="mr-3 font-mono text-xs text-[#91edff]">{{
                String(index + 1).padStart(2, "0")
              }}</span>{{ sample.title }}
            </h3>
            <span class="font-mono text-[10px]">#design-sample-{{ sample.id }}</span>
          </header>
          <div
            class="qz-stage overflow-hidden border-4 border-double border-[#d8d1dd] bg-[#080609] p-4"
          >
            <p
              class="-mx-4 -mt-4 mb-4 bg-gradient-to-r from-[#ff64d8] via-[#d39aff] to-[#91edff] px-3 py-1 text-[10px] font-bold text-black"
            >
              PERSONAL SPACE / 2008 想象练习 · 虚构示意
            </p>
            <div
              class="grid gap-4 sm:grid-cols-[minmax(160px,35%)_1fr]"
              :class="
                sample.kind === 'opening'
                  ? 'bg-[radial-gradient(ellipse_at_70%_40%,#7e126a,#080609_65%)]'
                  : 'bg-[#100912]'
              "
            >
              <figure
                class="qz-art relative m-0 grid min-h-40 place-items-center border-2 border-[#9677a0] bg-[#180d1c] p-4 text-center text-3xl text-[#ff64d8]"
                role="img"
                :aria-label="sample.kind === 'album' ? activePhoto.alt : sceneText(sample.kind)[2]"
                :data-photo="sample.kind === 'album' ? selectedPhoto : undefined"
              >
                <span aria-hidden="true">{{
                  sample.kind === "album"
                    ? selectedPhoto === "night"
                      ? "☾"
                      : selectedPhoto === "sunset"
                        ? "✦"
                        : "◉"
                    : sample.kind === "opening"
                      ? "✦ ♡"
                      : sample.kind === "diary"
                        ? "✕ ♫"
                        : sample.kind === "reading"
                          ? "♡"
                          : "★"
                }}</span>
                <figcaption
                  class="absolute bottom-1 left-1 bg-[#91edff] px-2 text-xs font-bold text-black"
                >
                  {{
                    sample.kind === "album"
                      ? activePhoto.title
                      : sample.kind === "opening"
                        ? "NO RULES."
                        : "原创图形 · 虚构示意"
                  }}
                </figcaption>
              </figure>
              <section class="min-w-0 p-2">
                <p
                  v-if="sample.kind === 'opening'"
                  class="qz-stars animate-[qz-pulse_3.6s_ease-in-out_infinite] text-sm tracking-widest motion-reduce:animate-none"
                  aria-hidden="true"
                >
                  ✦ · ★ · ✦ · ★ · ✦
                </p>
                <p class="font-mono text-[10px] text-[#91edff]">{{ sceneText(sample.kind)[1] }}</p>
                <h4 class="my-2 text-2xl font-black text-[#ff64d8] sm:text-4xl">
                  {{ sceneText(sample.kind)[0] }}
                </h4>
                <p v-for="line in sceneLines(sample.kind)" :key="line" class="my-2 leading-7">
                  {{ line }}
                </p>
                <blockquote
                  v-if="sceneText(sample.kind)[4]"
                  class="my-3 border-l-2 border-[#ff64d8] bg-[#180d1c] p-3"
                >
                  {{ sceneText(sample.kind)[4] }}
                </blockquote>
                <p
                  v-if="sceneText(sample.kind)[5]"
                  class="border-t border-dashed border-[#9677a0] pt-2 text-xs text-[#91edff]"
                >
                  {{ sceneText(sample.kind)[5] }}
                </p>
                <a v-if="sample.kind === 'diary'" href="#design-sample-reading"
                  >03 / 把这封信读完 ↗</a
                >
                <a v-if="sample.kind === 'reading'" href="#design-sample-states"
                  >去留言板，留一颗星 ↗</a
                >
              </section>
            </div>
            <fieldset
              v-if="sample.kind === 'album'"
              class="mt-4 grid grid-cols-3 gap-2 border-0 p-0"
            >
              <legend class="text-xs text-[#c5afc7]">相册图形选择</legend>
              <button
                v-for="(photo, photoIndex) in photos"
                :key="photo.id"
                type="button"
                class="qz-button"
                :class="{ 'border-[#ff64d8] text-[#91edff]': selectedPhoto === photo.id }"
                :aria-pressed="selectedPhoto === photo.id"
                @click="selectedPhoto = photo.id"
              >
                0{{ photoIndex + 1 }} / {{ photo.title }}
              </button>
              <p class="col-span-3 text-xs text-[#91edff]" aria-live="polite">
                {{ activePhoto.caption }}
              </p>
            </fieldset>
            <div
              v-if="sample.kind === 'states'"
              class="mt-4 flex flex-wrap items-center gap-3 border-t border-dashed border-[#9677a0] pt-3"
            >
              <button
                type="button"
                class="qz-button"
                :aria-pressed="playerActive"
                @click="playerActive = !playerActive"
              >
                {{ playerActive ? "已切换展示态" : "▷ 切换播放展示态" }}
              </button>
              <span aria-live="polite"
                >当前：{{ playerActive ? "展示态已切换" : "静止展示" }}
                · 无音频</span
              >
              <button type="button" class="qz-button" @click="messageDialog?.showModal()">
                查看留言预览
              </button>
              <button type="button" class="qz-button" disabled>发送留言 · 样张不可用</button>
            </div>
          </div>
          <p class="mt-2 flex flex-wrap justify-between gap-2 text-xs text-[#c5afc7]">
            <span>{{ sample.description }}</span><span>依据：{{ sample.basis }}</span>
          </p>
        </article>
      </div>
      <aside
        v-if="design.gallery.motion.description"
        id="design-motion"
        class="border-l-4 border-[#ff64d8] bg-[#180d1c] p-4"
      >
        <h2 class="font-bold">动效也属于设计本身</h2>
        <p>{{ design.gallery.motion.description }}</p>
        <p class="text-xs">样张动效只影响展示，不改变规则或业务数据。</p>
      </aside>
    </div>
    <dialog
      ref="messageDialog"
      class="max-w-[min(90vw,440px)] border-4 border-double border-[#d8d1dd] bg-[#180d1c] p-5 text-[#fff1fa]"
      aria-labelledby="qx-dialog-title"
      aria-describedby="qx-dialog-description"
    >
      <p
        class="-mx-5 -mt-5 bg-gradient-to-r from-[#ff64d8] to-[#91edff] p-2 text-xs font-bold text-black"
      >
        NEW MESSAGE / 预览窗口
      </p>
      <h2 id="qx-dialog-title" class="text-xl font-bold text-[#ff64d8]">╰☆ 给你留的星光</h2>
      <p id="qx-dialog-description">星星留在天上，脚印留在这里。<br>咱的友情，不掉线。</p>
      <p>虚构留言预览，没有发送或保存。</p>
      <button type="button" class="qz-button" @click="messageDialog?.close()">关闭预览</button>
    </dialog>
  </section>
</template>

<style scoped>
.qz-button {
  border: 2px outset #d8d1dd;
  background: linear-gradient(#463149, #180d1c 55%, #312036);
  font-weight: 700;
  color: #fff1fa;
}
@keyframes qz-pulse {
  50% {
    opacity: 0.55;
  }
}
@keyframes qz-enter {
  from {
    opacity: 0.2;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
