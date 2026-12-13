import { createApp } from "vue";
import "./style.css";
import { createRouter, createWebHistory } from "vue-router";
import App from "./App.vue";

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", name: "Desktop", component: () => import("./views/DesktopView.vue") },
    {
      path: "/",
      component: () => import("./layouts/ToolShell.vue"),
      children: [
        {
          path: "tool/:id",
          name: "ToolView",
          component: () => import("./views/ToolWrapper.vue"),
          props: true,
        },
      ],
    },
    {
      path: "/embed/:id",
      name: "EmbedView",
      component: () => import("./layouts/EmbedShell.vue"),
      props: true,
    },
  ],
});

const app = createApp(App);
app.use(router);
app.mount("#app");
