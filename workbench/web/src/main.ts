import { createApp } from "vue";
import AppRoot from "@/AppRoot.vue";
import { prepareDesktopPreferences } from "@/lib/desktopPreferences";
import router from "@/router";
import "@/style.css";

void prepareDesktopPreferences().finally(() => createApp(AppRoot).use(router).mount("#app"));
