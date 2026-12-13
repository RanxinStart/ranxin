import { createApp } from "vue";
import AppRoot from "@/AppRoot.vue";
import router from "@/router";
import "@/style.css";

document.title = __DESKTOP_NAME__;
createApp(AppRoot).use(router).mount("#app");
