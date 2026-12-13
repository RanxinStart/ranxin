<template>
  <div class="h-min relative overflow-hidden">
    <slot :key="key" />
    <transition name="fade">
      <div v-if="showLoading">
        <!-- 矩形加载动画 - 根据progress属性控制高度 -->
        <div class="loader" :style="loaderStyle">
          {{ progress.toFixed(0) }}%
        </div>
        <!-- 四角星 -->
        <div class="absolute top-0 left-0 w-full h-full z-[4] pointer-events-none">
          <div class="star"></div>
          <div class="star"></div>
          <div class="star"></div>
          <div class="star"></div>
          <div class="star"></div>
          <div class="star"></div>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup lang="ts">
import { randomRange } from "@/utils/math";
import { computed, onUnmounted } from "vue";

type TProps = {
  loading: boolean | Promise<any>;
};
const props = defineProps<TProps>();
const progress = ref(0);
const loadingComplete = ref(false);
const showLoading = ref(false);
const key = ref(Math.random());

/**
 * 计算加载动画的样式
 */
const loaderStyle = computed(() => {
  const value = Math.max(0, Math.min(100, progress.value));
  return {
    height: `calc(${100 - value}% + calc(50px * ${value / 100}))`,
  };
});

/**
/**
 * 模拟加载进度函数
 * @param callback 进度更新回调函数
 * @returns 停止模拟的函数
 */
let timer: ReturnType<typeof setTimeout> | null = null;
let isSimulating = false;

const stopSimulating = () => {
  isSimulating = false;
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
};

const simulateLoading = () => {
  if (isSimulating) return;
  isSimulating = true;

  const step = () => {
    if (!isSimulating) return;

    // 加载完成后，停止
    if (progress.value >= 100) {
      stopSimulating();
      hideLoading();
      return;
    }

    // 根据当前进度调整增长速度
    let delay = 0;
    if (loadingComplete.value === true) {
      // 极快增长
      delay = randomRange(5, 10);
    } else if (progress.value < 30) {
      // 1~30: 快速增长
      delay = randomRange(25, 70);
    } else if (progress.value < 50) {
      // 30~50: 中速增长
      delay = randomRange(70, 150);
    } else if (progress.value < 80) {
      // 50~80: 慢速增长
      delay = randomRange(200, 300);
    } else if (progress.value < 95) {
      // 80~95: 极慢速增长
      delay = randomRange(300, 700);
    } else {
      // 95~99: 极慢速增长
      delay = randomRange(700, 3000);
    }
    progress.value += 1;
    timer = setTimeout(step, delay);
  };

  // 开始模拟
  step();
};

/**
 * 计算loading状态
 */
watch(
  () => props.loading,
  (newLoading) => {
    if (typeof newLoading === "boolean") {
      if (newLoading) {
        showLoading.value = true;
        progress.value = 0;
        loadingComplete.value = false;
        simulateLoading();
      } else {
        loadingComplete.value = true;
      }
    } else if (newLoading instanceof Promise) {
      Promise.race([newLoading, Promise.resolve("%没有立即加载成功%")]).then(
        (value) => {
          if (value === "%没有立即加载成功%") {
            progress.value = 0;
            showLoading.value = true;
            loadingComplete.value = false;
            simulateLoading();
          }
          newLoading.finally(() => {
            loadingComplete.value = true;
          });
        },
      );
    }
  },
  {
    immediate: true,
  },
);

// 延迟隐藏 1s
function hideLoading() {
  stopSimulating();
  setTimeout(() => {
    showLoading.value = false;
    key.value = Math.random();
  }, 500);
}

onUnmounted(() => {
  stopSimulating();
});
</script>

<style scoped>
.loader {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 100%;
  min-height: 50px;
  height: 0%;
  margin: auto;
  background: #000a;
  z-index: 3;
  transition: transform 0.3s ease;
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
}

.star {
  position: absolute;
  width: 12px;
  height: 12px;
  opacity: 0.8;

  &::before,
  &::after {
    content: "";
    position: absolute;
    background: #fff;
    border-radius: 1px;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
  }

  &::before {
    width: 100%;
    height: 2px;
  }

  &::after {
    width: 2px;
    height: 100%;
  }

  /* 固定位置的星星 */
  &:nth-child(1) {
    top: 15%;
    left: 20%;
  }
  &:nth-child(2) {
    top: 25%;
    left: 75%;
  }
  &:nth-child(3) {
    top: 60%;
    left: 15%;
  }
  &:nth-child(4) {
    top: 45%;
    left: 85%;
  }
  &:nth-child(5) {
    top: 70%;
    left: 65%;
  }
  &:nth-child(6) {
    top: 35%;
    left: 40%;
  }

  /* 闪烁动画 */
  &:nth-child(odd) {
    animation: twinkle 2s infinite ease-in-out;
  }

  &:nth-child(even) {
    animation: twinkle 2.5s infinite ease-in-out;
  }
}

@keyframes twinkle {
  0%,
  100% {
    opacity: 0.4;
    transform: scale(0.8);
  }
  50% {
    opacity: 1;
    transform: scale(1.2) rotate(45deg);
  }
}
/* 淡入淡出动画效果 */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
