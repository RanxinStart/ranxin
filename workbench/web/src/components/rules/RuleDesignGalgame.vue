<script setup lang="ts">
import type { CSSProperties } from "vue";
import { computed, ref } from "vue";
import RuleDesignGalgameSample from "@/components/rules/RuleDesignGalgameSample.vue";
import type { RuleDesign } from "@/types/rules";
import "./RuleDesignGalgame.css";

const props = defineProps<{ design: RuleDesign }>();
const samples = computed(() => props.design.gallery?.samples ?? []);
const palette = computed(() => props.design.palette ?? []);
const typography = computed(() => props.design.typography ?? []);
const paused = ref(false);
const replayKey = ref(0);
const themeStyle = computed(
  () =>
    ({
      "--gal-bg": palette.value[0]?.value ?? "#0b1020",
      "--gal-panel": palette.value[1]?.value ?? "#1a1a2e",
      "--gal-pink": palette.value[2]?.value ?? "#ffb7c5",
      "--gal-fade": `${props.design.gallery?.motion.fadeMs ?? 400}ms`,
      "--gal-breathe": `${props.design.gallery?.motion.breatheMs ?? 4000}ms`,
    }) as CSSProperties,
);

function replaySamples(): void {
  replayKey.value += 1;
}
</script>

<template>
  <section id="design-preview" class="galgame-design" :style="themeStyle">
    <aside id="design-reference" class="gal-reference">
      <p class="gal-kicker">OPTIONAL REFERENCE</p>
      <h2>可选设计参考 · 按需采用</h2>
      <p>{{ design.usage?.summary ?? "按实际页面内容选择适用的构图、组件与动效。" }}</p>
    </aside>

    <header class="gal-hero">
      <p class="gal-kicker">VISUAL NOVEL / 设计样张</p>
      <h2>{{ design.title }}</h2>
      <p>{{ design.subtitle }}</p>
      <blockquote v-if="design.dialogue">{{ design.dialogue }}</blockquote>
      <p v-if="design.caption">{{ design.caption }}</p>
    </header>

    <section v-if="samples.length" class="gal-gallery" aria-labelledby="gal-gallery-title">
      <header class="gal-gallery-heading">
        <div>
          <p class="gal-kicker">FIVE FICTIONAL SCENES</p>
          <h2 id="gal-gallery-title">把理念放进不同的画面里</h2>
        </div>
        <div class="gal-actions">
          <button type="button" @click="replaySamples">重播演示</button>
          <button type="button" :aria-pressed="paused" @click="paused = !paused">
            {{ paused ? "继续动效" : "暂停动效" }}
          </button>
        </div>
      </header>
      <nav class="gal-nav" aria-label="设计样张">
        <a
          v-for="(sample, index) in samples"
          :key="sample.id"
          :href="`#design-sample-${sample.id}`"
        >
          {{ String(index + 1).padStart(2, "0") }}
          · {{ sample.title }}
        </a>
      </nav>
      <div :key="replayKey" class="gal-samples" :class="{ 'motion-paused': paused }">
        <article
          v-for="(sample, index) in samples"
          :id="`design-sample-${sample.id}`"
          :key="sample.id"
          class="gal-sample"
        >
          <header class="gal-sample-heading">
            <h3><span>{{ String(index + 1).padStart(2, "0") }}</span>{{ sample.title }}</h3>
            <span>#design-sample-{{ sample.id }}</span>
          </header>
          <RuleDesignGalgameSample :design="design" :sample="sample" :paused="paused" />
          <p class="gal-description">
            <span>{{ sample.description }}</span><span>依据：{{ sample.basis }}</span>
          </p>
        </article>
      </div>
      <aside v-if="design.gallery?.motion.description" id="design-motion" class="gal-motion">
        <h3>动效也属于设计本身</h3>
        <p>{{ design.gallery.motion.description }}</p>
        <p>样张动效只影响展示，不改变规则或业务数据。</p>
      </aside>
    </section>

    <section v-if="palette.length" id="palette" class="gal-tokens">
      <h2>配色表</h2>
      <div>
        <article v-for="color in palette" :key="color.label">
          <span :style="{ backgroundColor: color.value }" aria-hidden="true" />
          <strong>{{ color.label }}</strong>
          <code>{{ color.value }}</code>
        </article>
      </div>
      <p v-if="design.paletteNote">{{ design.paletteNote }}</p>
    </section>
    <section v-if="typography.length" id="typography" class="gal-tokens">
      <h2>字体层次</h2>
      <div>
        <article v-for="type in typography" :key="type.label">
          <p>{{ type.label }}</p>
          <p :class="`font-${type.role}`">{{ type.sample }}</p>
          <p>{{ type.reason }}</p>
        </article>
      </div>
    </section>
  </section>
</template>
