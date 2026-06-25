<template>
  <div class="flex min-h-screen h-screen overflow-hidden relative app-root-bg">
    <TheSidebar />

    <main class="main-content flex-1 flex flex-col min-h-screen transition-[margin-left] duration-300 ease-in-out">
      <TheTopbar />

      <div class="flex-1 w-full h-screen overflow-y-auto pt-14 max-lg:pt-[76px] max-md:pt-[72px] max-[480px]:pt-[68px] min-[1920px]:pt-[104px] min-[2560px]:pt-16 min-[3840px]:pt-32">
        <div id="sticky-area" class="sticky top-0 z-15"></div>
        <div class="p-5 max-lg:p-4 max-md:p-3 max-[480px]:p-3 min-[1920px]:px-8 min-[1920px]:py-8 min-[2560px]:px-10 min-[2560px]:py-10 min-[3840px]:px-12 min-[3840px]:py-12">
          <slot name="content" />
        </div>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import TheSidebar from './TheSidebar.vue'
import TheTopbar from './TheTopbar.vue'
</script>

<style scoped>
.app-root-bg {
  background: linear-gradient(135deg, var(--color-bg-deepest) 0%, var(--color-bg-dark) 50%, var(--color-bg-deep) 100%);
}

.main-content {
  margin-left: var(--sidebar-width, 220px);
}

@media (max-width: 1024px) {
  .main-content {
    margin-left: 180px;
  }
}

@media (max-width: 768px) {
  .main-content {
    margin-left: 0;
  }
}
</style>
