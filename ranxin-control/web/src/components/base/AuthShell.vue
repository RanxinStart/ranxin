<template>
  <div class="grid min-h-dvh place-items-center bg-rx-bg p-4 sm:p-6">
    <div
      class="grid w-full max-w-[1020px] overflow-hidden rounded-2xl border border-rx-border bg-rx-panel md:grid-cols-2"
    >
      <section
        class="flex flex-col justify-between gap-6 bg-rx-panel-elevated px-7 py-7 md:gap-12 md:px-11 md:py-14"
      >
        <slot name="intro" />
      </section>
      <section class="self-center px-7 py-7 md:px-11 md:py-14">
        <slot />
      </section>
    </div>
  </div>
</template>
