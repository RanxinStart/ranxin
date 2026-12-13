<script setup lang="tsx">
import { invoke } from "@tauri-apps/api/core";

const greetMsg = ref("");
const name = ref("");

async function greet() {
  greetMsg.value = await invoke("greet", { name: name.value });
}

// testRender removed

const features = [
  { icon: "🎮", title: "游戏管理", desc: "便捷的游戏分类与启动" },
  { icon: "🖼️", title: "资源整合", desc: "统一的资源文件管理" },
  { icon: "⚡", title: "快速启动", desc: "秒级启动游戏应用" },
];

</script>

<template>
  <main class="min-h-screen flex flex-col items-center justify-center p-10 relative overflow-hidden bg-gradient-to-br from-[var(--color-bg-deepest)] via-[var(--color-bg-panel)] to-[var(--color-bg-deep)]">
    <div class="absolute inset-0 overflow-hidden pointer-events-none">
      <div class="orb orb-1"></div>
      <div class="orb orb-2"></div>
      <div class="orb orb-3"></div>
    </div>

    <header class="text-center z-1 mb-[60px]">
      <div class="flex flex-col items-center mb-5">
        <div class="text-[80px] mb-4 logo-icon">🌸</div>
        <h1 class="text-[72px] font-extrabold m-0 tracking-[8px] bg-gradient-to-r from-[var(--color-primary-deep)] to-[var(--color-secondary-deep)] bg-clip-text text-transparent">
          有观
        </h1>
      </div>
      <p class="text-lg text-white/70 my-3 mx-0 tracking-wider">简洁高效的游戏文件管理器</p>

      <div class="flex gap-3 justify-center flex-wrap">
        <span class="px-4 py-1.5 bg-white/10 border border-white/20 rounded-2xl text-[13px] text-white/80 backdrop-blur-lg">Tauri</span>
        <span class="px-4 py-1.5 bg-white/10 border border-white/20 rounded-2xl text-[13px] text-white/80 backdrop-blur-lg">Vue 3</span>
        <span class="px-4 py-1.5 bg-white/10 border border-white/20 rounded-2xl text-[13px] text-white/80 backdrop-blur-lg">TypeScript</span>
      </div>
    </header>

    <section class="grid grid-cols-3 gap-6 max-w-[900px] w-full z-1 mb-[60px] max-md:grid-cols-1 max-md:max-w-[400px]">
      <div class="feature-card" v-for="f in features" :key="f.title">
        <div class="text-[48px] mb-4">{{ f.icon }}</div>
        <h3 class="text-xl text-white m-0 mb-2">{{ f.title }}</h3>
        <p class="text-sm text-white/60 m-0">{{ f.desc }}</p>
      </div>
    </section>

    <section class="z-1 w-full max-w-[500px]">
      <div class="flex gap-3 bg-white/5 p-2 rounded-2xl border border-white/10 backdrop-blur-lg">
        <input
          id="name-input"
          v-model="name"
          placeholder="输入你的名字..."
          class="flex-1 bg-transparent border-none px-5 py-3.5 text-base text-white outline-none placeholder:text-white/40"
        />
        <button class="action-btn" @click="greet">
          开始探索
        </button>
      </div>
      <p v-if="greetMsg" class="text-center text-theme mt-5 text-lg">{{ greetMsg }}</p>
    </section>

    <footer class="absolute bottom-5 text-white/40 text-[13px]">
      <p>Built with 💜 using Tauri + Vue</p>
    </footer>
  </main>
</template>

<style scoped>
.orb {
  position: absolute;
  border-radius: 50%;
  filter: blur(80px);
  opacity: 0.5;
}

.orb-1 {
  width: 400px;
  height: 400px;
  background: radial-gradient(circle, var(--color-primary-deep) 0%, transparent 70%);
  top: -100px;
  right: -100px;
  animation: float 8s ease-in-out infinite;
}

.orb-2 {
  width: 300px;
  height: 300px;
  background: radial-gradient(circle, var(--color-secondary-deep) 0%, transparent 70%);
  bottom: -50px;
  left: -50px;
  animation: float 10s ease-in-out infinite reverse;
}

.orb-3 {
  width: 200px;
  height: 200px;
  background: radial-gradient(circle, #4158d0 0%, transparent 70%);
  top: 50%;
  left: 30%;
  animation: float 6s ease-in-out infinite 2s;
}

@keyframes float {
  0%, 100% { transform: translateY(0) scale(1); }
  50% { transform: translateY(-30px) scale(1.05); }
}

.logo-icon {
  animation: bounce 2s ease-in-out infinite;
  filter: drop-shadow(0 0 20px var(--color-shadow-pink-strong));
}

@keyframes bounce {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-10px); }
}

.feature-card {
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 20px;
  padding: 32px 24px;
  text-align: center;
  backdrop-filter: blur(10px);
  transition: all 0.3s ease;

  &:hover {
    transform: translateY(-8px);
    border-color: var(--color-border-pink-hover);
    box-shadow: 0 20px 40px var(--color-shadow-pink);
  }
}

.action-btn {
  border-radius: 12px !important;
  background: linear-gradient(135deg, var(--color-primary-deep), var(--color-secondary-deep)) !important;
  border: none;
  padding: 0 28px;
  font-weight: 600;
  transition: all 0.3s ease;

  &:hover {
    transform: scale(1.05);
    box-shadow: 0 8px 24px var(--color-shadow-pink-strong);
  }
}
</style>