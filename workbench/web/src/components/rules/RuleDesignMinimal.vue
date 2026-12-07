<script setup lang="ts">
import type { CSSProperties } from "vue";
import { computed, ref } from "vue";
import RuleDesignMinimalSample from "@/components/rules/RuleDesignMinimalSample.vue";
import type { RuleDesign } from "@/types/rules";
import "./RuleDesignMinimal.css";

const props = defineProps<{ design: RuleDesign }>();
const samples = computed(() => props.design.gallery?.samples ?? []);
const palette = computed(() => props.design.palette ?? []);
const typography = computed(() => props.design.typography ?? []);
const darkTheme = ref(false);
const themeStyle = computed(
  () =>
    ({
      "--min-accent": palette.value.find((item) => item.token === "--accent")?.value ?? "#225d74",
      "--min-fade": `${props.design.gallery?.motion.fadeMs ?? 180}ms`,
      "--min-transition": `${props.design.gallery?.motion.transitionMs ?? 180}ms`,
    }) as CSSProperties,
);
</script>

<template>
  <section
    id="design-preview"
    class="minimal-design"
    :data-theme="darkTheme ? 'dark' : 'light'"
    :style="themeStyle"
  >
    <aside id="design-reference" class="minimal-reference">
      <p class="minimal-eyebrow">OPTIONAL REFERENCE</p>
      <h2>可选设计参考 · 按需采用</h2>
      <p>{{ design.usage?.summary ?? "按实际页面内容选择适用的构图、组件与动效。" }}</p>
    </aside>
    <header class="minimal-hero">
      <div>
        <p class="minimal-eyebrow">VISUAL MINIMALISM / 设计样张</p>
        <h2>{{ design.title }}</h2>
        <p>{{ design.subtitle }}</p>
        <blockquote v-if="design.dialogue">{{ design.dialogue }}</blockquote>
        <p v-if="design.caption">{{ design.caption }}</p>
      </div>
      <button type="button" :aria-pressed="darkTheme" @click="darkTheme = !darkTheme">
        {{ darkTheme ? "切换浅色样张" : "切换深色样张" }}
      </button>
    </header>

    <section
      v-if="samples.length"
      class="minimal-sample-gallery"
      aria-labelledby="minimal-gallery-title"
    >
      <div class="minimal-gallery-heading">
        <div>
          <p class="minimal-eyebrow">FIVE FICTIONAL SCENES</p>
          <h2 id="minimal-gallery-title">把理念放进不同的画面里</h2>
        </div>
        <nav class="minimal-sample-nav" aria-label="设计样张">
          <a
            v-for="(sample, index) in samples"
            :key="sample.id"
            :href="`#design-sample-${sample.id}`"
          >
            {{ String(index + 1).padStart(2, "0") }}
            · {{ sample.title }}
          </a>
        </nav>
      </div>
      <div class="minimal-samples">
        <article
          v-for="(sample, index) in samples"
          :id="`design-sample-${sample.id}`"
          :key="sample.id"
          class="minimal-sample"
        >
          <header class="minimal-sample-heading">
            <h3><span>{{ String(index + 1).padStart(2, "0") }}</span>{{ sample.title }}</h3>
            <span>#design-sample-{{ sample.id }}</span>
          </header>
          <div class="minimal-window">
            <div class="minimal-window-bar">
              <span class="minimal-window-dots" aria-hidden="true">● ● ●</span>
              <span>{{ String(index + 1).padStart(2, "0") }} / {{ sample.title }}</span>
              <span>FORM STUDY</span>
            </div>
            <RuleDesignMinimalSample :design="design" :sample="sample" />
          </div>
          <p class="minimal-description">
            <span>{{ sample.description }}</span><span>依据：{{ sample.basis }}</span>
          </p>
        </article>
      </div>
      <aside
        v-if="design.gallery?.motion.description"
        id="design-motion"
        class="minimal-motion-note"
      >
        <h3>动效也属于设计本身</h3>
        <p>{{ design.gallery.motion.description }}</p>
        <p>样张动效只影响展示，不改变规则或业务数据。</p>
      </aside>
    </section>

    <section v-if="palette.length" id="palette" class="minimal-tokens">
      <h2>配色表</h2>
      <div>
        <article v-for="color in palette" :key="color.label">
          <span :style="{ backgroundColor: color.value }" aria-hidden="true" />
          <strong>{{ color.label }}</strong><code>{{ color.value }}</code>
        </article>
      </div>
      <p v-if="design.paletteNote">{{ design.paletteNote }}</p>
    </section>
    <section v-if="typography.length" id="typography" class="minimal-tokens">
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
