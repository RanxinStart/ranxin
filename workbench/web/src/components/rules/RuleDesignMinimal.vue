<script setup lang="ts">
import { computed, ref } from "vue";
import RuleDesignMinimalSample from "@/components/rules/RuleDesignMinimalSample.vue";
import type { RuleDesign } from "@/types/rules";
import "./RuleDesignMinimal.css";

const props = defineProps<{ design: RuleDesign }>();
const darkTheme = ref(false);
const samples = computed(() => props.design.gallery?.samples ?? []);
const colors = computed(() => {
  const groups = new Map<string, NonNullable<RuleDesign["palette"]>>();
  for (const color of props.design.palette ?? []) {
    const key = color.token ?? color.label;
    groups.set(key, [...(groups.get(key) ?? []), color]);
  }
  return [...groups.entries()];
});
const themeStyle = computed(() => {
  const style: Record<string, string> = {
    "--min-motion": `${props.design.gallery?.motion.transitionMs ?? 180}ms`,
  };
  for (const [token, values] of colors.value) {
    if (token.startsWith("--")) {
      const item = values[darkTheme.value ? 1 : 0] ?? values[0];
      if (item) style[`--min-${token.slice(2)}`] = item.value;
    }
  }
  return style;
});
</script>

<template>
  <section
    id="design-preview"
    class="minimal-design"
    :data-theme="darkTheme ? 'dark' : 'light'"
    :style="themeStyle"
  >
    <header id="design-reference" class="min-hero">
      <div class="min-mast">
        <p class="min-overline">视觉语言<span aria-hidden="true"> / </span>设计参考 01</p>
        <fieldset class="min-segment" aria-label="样张主题">
          <button type="button" :aria-pressed="!darkTheme" @click="darkTheme = false">浅色</button>
          <button type="button" :aria-pressed="darkTheme" @click="darkTheme = true">深色</button>
        </fieldset>
      </div>
      <h2>{{ design.title }}</h2>
      <p class="min-hero-lede">{{ design.subtitle }}</p>
      <p class="min-hero-note">{{ design.caption }}</p>
    </header>

    <section v-if="samples.length" aria-labelledby="minimal-gallery-title">
      <div class="min-gallery-heading">
        <h3 id="minimal-gallery-title">五种阅读任务</h3>
        <p>同一份馆藏，用不同方式回答不同的问题。</p>
      </div>
      <nav class="min-index" aria-label="设计样张">
        <a
          v-for="(sample, index) in samples"
          :key="sample.id"
          :href="`#design-sample-${sample.id}`"
        >
          <span class="min-mono">{{ String(index + 1).padStart(2, "0") }}</span>{{ sample.title }}
        </a>
      </nav>
      <article
        v-for="(sample, index) in samples"
        :id="`design-sample-${sample.id}`"
        :key="sample.id"
        class="min-sample"
      >
        <header class="min-sample-heading">
          <span class="min-mono">{{ String(index + 1).padStart(2, "0") }}</span>
          <h3>{{ sample.title }}</h3>
        </header>
        <div class="min-window">
          <RuleDesignMinimalSample :sample="sample" />
        </div>
        <div class="min-footnote">
          <p>{{ sample.description }}</p>
          <span class="min-mono">{{ sample.basis }}</span>
        </div>
      </article>
      <aside v-if="design.gallery?.motion.description" id="design-motion" class="min-method">
        <h3>动效说明</h3>
        <p>{{ design.gallery.motion.description }}</p>
      </aside>
    </section>

    <section v-if="colors.length" id="palette" class="min-reference">
      <h3>色彩角色</h3>
      <p>{{ design.paletteNote }}</p>
      <dl class="min-palette">
        <div v-for="[ token, pair ] in colors" :key="token" class="min-swatch">
          <dt>{{ pair[0]?.label.split(" · ")[0] }} <code>{{ token }}</code></dt>
          <dd v-for="color in pair" :key="color.label">
            <span class="min-chip" :style="{ backgroundColor: color.value }" aria-hidden="true" />
            <code>{{ color.value }}</code>
            <span>{{ color.label.split(" · ")[1] }}</span>
          </dd>
        </div>
      </dl>
    </section>
    <section v-if="design.typography?.length" id="typography" class="min-reference">
      <h3>排版刻度</h3>
      <ul class="min-type">
        <li v-for="(type, index) in design.typography" :key="type.label">
          <span>{{ type.label }}</span>
          <p :class="{ 'min-mono': type.role === 'mono', 'min-type-title': index === 0 }">
            {{ type.sample }}
          </p>
          <span>{{ type.reason }}</span>
        </li>
      </ul>
    </section>
  </section>
</template>
