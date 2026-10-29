<template>
  <div class="shell">
    <TheSidebar />

    <div class="shell__main">
      <TheTopbar />

      <main class="shell__content">
        <div class="shell__inner">
          <slot name="content" />

          <footer class="shell__foot">
            <span class="shell__foot-mark" aria-hidden="true" />
            <span>ranxin-agent-memory</span>
            <span class="shell__foot-dot">·</span>
            <span>v{{ version }}</span>
          </footer>
        </div>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import TheSidebar from './TheSidebar.vue'
import TheTopbar from './TheTopbar.vue'

const version = __APP_VERSION__
</script>

<style scoped>
.shell {
  min-height: 100vh;
}

.shell__main {
  margin-left: var(--rail-w);
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.shell__content {
  flex: 1;
  width: 100%;
  padding: 30px 32px 0;
}

.shell__inner {
  width: 100%;
  max-width: var(--content-max);
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  min-height: calc(100vh - 54px - 30px);
}

.shell__foot {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  margin-top: auto;
  padding: 40px 0 22px;
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--fg-4);
  opacity: 0.65;
}

.shell__foot-mark {
  width: 24px;
  height: 1px;
  background: var(--line-3);
}

.shell__foot-dot {
  opacity: 0.6;
}

@media (max-width: 1023px) {
  .shell__main {
    margin-left: 0;
  }

  .shell__content {
    padding: 22px 18px 0;
  }
}

@media (max-width: 520px) {
  .shell__content {
    padding: 18px 14px 0;
  }
}

@media (min-width: 1920px) {
  .shell__content {
    padding: 40px 48px 0;
  }
}
</style>
