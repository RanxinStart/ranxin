<template>
  <section class="layout-header flex items-center justify-between">
      <slot name="title" />
      <div class="flex items-center flex-nowrap">
        <slot name="default" />
      </div>
  </section>
</template>
