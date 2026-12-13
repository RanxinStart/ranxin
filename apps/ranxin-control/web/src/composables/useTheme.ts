import { useStorage } from "@vueuse/core";
import { watch } from "vue";

const theme = useStorage<"light" | "dark">("ranxin-control-theme", "light");
watch(
  theme,
  (value) => {
    document.documentElement.dataset.theme = value;
    document.documentElement.style.colorScheme = value;
  },
  { immediate: true },
);
export function useTheme() {
  return {
    theme,
    toggleTheme: () => {
      theme.value = theme.value === "light" ? "dark" : "light";
    },
  };
}
