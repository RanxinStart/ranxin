import { createRouter, createWebHashHistory } from "vue-router";
import RuntimeView from "@/views/RuntimeView.vue";

export default createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: "/", component: RuntimeView },
    { path: "/settings", component: () => import("@/views/SettingsView.vue") },
    { path: "/:pathMatch(.*)*", redirect: "/" },
  ],
});
