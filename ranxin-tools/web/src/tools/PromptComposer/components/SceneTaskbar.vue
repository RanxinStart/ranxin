<script setup lang="ts">
interface TaskbarWindow {
  id: string;
  title: string;
  open: boolean;
}

defineProps<{
  windows: TaskbarWindow[];
  activeId: string | null;
}>();

const emit = defineEmits<(e: "activate", id: string) => void>();
</script>

<template>
  <aside class="flex w-44 shrink-0 flex-col gap-1 border-r border-gold-line/50 bg-paper/60 p-2">
    <div class="mb-1 flex items-center gap-2 px-1">
      <span class="font-serif text-xs font-semibold text-ink">窗口</span>
      <span class="font-mono text-[10px] text-ink-mute">{{ windows.length }}</span>
    </div>
    <button
      v-for="win in windows"
      :key="win.id"
      type="button"
      class="flex items-center gap-2 rounded-button border px-2 py-1.5 text-left text-[11px] transition-colors"
      :class="
        win.open && win.id === activeId
          ? 'border-gold bg-gold/10 text-gold'
          : 'border-transparent text-ink-dim hover:border-gold-line/60 hover:text-ink'
      "
      :title="win.open ? '切换/聚焦窗口' : '打开窗口'"
      @click="emit('activate', win.id)"
    >
      <span
        class="h-1.5 w-1.5 shrink-0 rounded-full"
        :class="win.open ? (win.id === activeId ? 'bg-gold' : 'bg-sky') : 'bg-ink-mute/40'"
      />
      <span class="min-w-0 flex-1 truncate">{{ win.title }}</span>
    </button>
    <p class="mt-2 px-1 text-[10px] leading-snug text-ink-mute">
      点击任务栏打开或切换窗口；窗口标题栏可拖动。
    </p>
  </aside>
</template>
