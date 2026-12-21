import { createApp } from "vue";
import AppRoot from "@/AppRoot.vue";
import { prepareDesktopPreferences } from "@/lib/desktopPreferences";
import { loadPrompts } from "@/lib/promptTemplates";
import router from "@/router";
import "@/style.css";

void Promise.all([prepareDesktopPreferences(), loadPrompts()]).finally(() =>
  createApp(AppRoot).use(router).mount("#app"),
);
