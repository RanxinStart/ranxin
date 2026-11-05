<script setup lang="ts">
import { computed } from "vue";
import { getToolsList } from "@/registry/tools";

const tools = getToolsList();
const chapter = computed(() => String(tools.length).padStart(2, "0"));
</script>

<template>
  <div class="mx-auto w-full">
    <section class="grid items-center gap-10 py-14 md:grid-cols-[minmax(0,1fr)_240px] md:py-[84px]">
      <div>
        <div class="mb-5 text-[11px] tracking-[0.3em] text-gold">A QUIET WORKSPACE</div>
        <h1
          class="gold-text mb-6 font-serif text-[clamp(44px,7vw,76px)] font-semibold leading-[1.08] tracking-[0.06em]"
        >
          工具之间
        </h1>
        <p class="max-w-[30em] text-sm leading-8 tracking-[0.02em] text-moon-dim">
          把效率藏进一段安静的日常。{{ chapter }} 件常用的小工具，各自站在自己的位置上，等你翻开。
        </p>
      </div>

      <div class="sigil hidden md:block">
        <span class="sigil-glow" />
        <em>{{ chapter }}</em>
      </div>
    </section>

    <section class="border-t border-moon/10">
      <router-link
        v-for="(tool, index) in tools"
        :key="tool.id"
        :to="`/tool/${tool.id}`"
        class="group grid grid-cols-[40px_minmax(0,1fr)] items-center gap-x-4 border-b border-moon/[0.07] border-l-2 border-l-transparent px-[18px] py-[26px] transition-all duration-200 hover:border-l-gold hover:bg-gold/[0.06] hover:pl-[26px] md:grid-cols-[52px_minmax(0,1fr)_76px] md:gap-x-[22px]"
      >
        <span class="diamond font-serif text-[13px] tracking-[0.16em] text-gold/70">
          {{ String(index + 1).padStart(2, "0") }}
        </span>
        <div>
          <h2
            class="mb-1.5 font-serif text-[20px] font-semibold tracking-[0.06em] text-moon transition-colors group-hover:text-gold"
          >
            {{ tool.name }}
          </h2>
          <p class="text-[12.5px] leading-[1.8] tracking-[0.02em] text-moon-dim">
            {{ tool.description }}
          </p>
        </div>
        <span
          class="hidden justify-self-end text-[11px] tracking-[0.2em] text-moon-mute transition-all duration-200 group-hover:translate-x-1 group-hover:text-sakura md:block"
        >
          进入 ⟶
        </span>
      </router-link>
    </section>

    <div class="flex items-center justify-between pb-16 pt-9">
      <span class="font-serif text-sm italic tracking-[0.16em] text-moon-mute">Select a tool</span>
      <span class="mx-5 h-px flex-1 bg-gradient-to-r from-gold/30 to-transparent" />
      <span class="text-[10.5px] tracking-[0.22em] text-moon-mute">NO BACKGROUND / 2026</span>
    </div>
  </div>
</template>

<style scoped>
.sigil {
  position: relative;
  height: 240px;
  border: 1px solid rgba(212, 175, 55, 0.22);
}

.sigil::before,
.sigil::after {
  content: "";
  position: absolute;
  width: 26px;
  height: 26px;
  border: 1px solid var(--color-gold);
}

.sigil::before {
  top: -1px;
  left: -1px;
  border-right: 0;
  border-bottom: 0;
}

.sigil::after {
  bottom: -1px;
  right: -1px;
  border-left: 0;
  border-top: 0;
}

.sigil-glow {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 128px;
  height: 128px;
  margin: -64px 0 0 -64px;
  border-radius: 50%;
  background: radial-gradient(
    circle,
    rgba(255, 183, 197, 0.16),
    rgba(255, 183, 197, 0.03) 58%,
    transparent 70%
  );
  filter: blur(6px);
}

.sigil em {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-family: var(--font-serif);
  font-style: normal;
  font-size: 54px;
  letter-spacing: 0.2em;
  color: rgba(232, 230, 240, 0.14);
}
</style>
