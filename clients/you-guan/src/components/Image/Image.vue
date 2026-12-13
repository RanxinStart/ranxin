<script lang="ts" setup>
import { ref } from "vue";
type TProps = {
  defaultSrc?: string;
  src?: string | Promise<string>;
};

const props = defineProps<TProps>();
const attrs = useAttrs();

const resolveSrc = ref<string>("");
const loading = ref<boolean>(false);
const emit = defineEmits(["click", "contextmenu"]);

// 监听 src 变化，更新 resolveSrc
watch(
  () => props.src,
  (newVal) => {
    if (typeof newVal === "string") {
      resolveSrc.value = newVal;
    } else if (newVal) {
      Promise.race([newVal, Promise.resolve("%没有立即加载成功%")]).then(
        (value) => {
          if (value === "%没有立即加载成功%") {
            loading.value = true;
          }
          newVal
            .then((res) => {
              resolveSrc.value = res;
            })
            .finally(() => {
              loading.value = false;
            });
        },
      );
    } else {
      resolveSrc.value = props.defaultSrc || "";
    }
  },
  { immediate: true },
);
</script>
<template>
  <div class="relative">
    <img
      class="image-component"
      loading="lazy"
      :src="resolveSrc"
      @click="$emit('click')"
      @contextmenu="$emit('contextmenu')"
      v-bind="attrs"
    />
    <div v-if="loading" class="absolute inset-0 flex items-center justify-center bg-black/30">
      <svg class="animate-spin h-8 w-8 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
        <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
        <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
      </svg>
    </div>
  </div>
</template>
<style lang="scss" scoped>
:where(.image-component) {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
