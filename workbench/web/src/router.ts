import { createRouter, createWebHistory } from "vue-router";
import ProjectView from "@/views/ProjectView.vue";
import RuleLibraryView from "@/views/RuleLibraryView.vue";
import WorkbenchView from "@/views/WorkbenchView.vue";

export default createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/registry", name: "registry", component: () => import("@/views/RegistryView.vue") },
    { path: "/map", name: "map", component: () => import("@/views/MapView.vue") },
    { path: "/", name: "home", component: () => import("@/views/HomeView.vue") },
    { path: "/baselines", name: "baselines", component: () => import("@/views/BaselinesView.vue") },
    { path: "/git", name: "git", component: () => import("@/views/GitView.vue") },
    { path: "/jobs", name: "jobs", component: () => import("@/views/JobsView.vue") },
    { path: "/health", name: "health", component: () => import("@/views/MapView.vue") },
    { path: "/studio", name: "workbench", components: { catalog: WorkbenchView } },
    {
      path: "/projects/:id",
      name: "project",
      components: { default: ProjectView, catalog: WorkbenchView },
    },
    { path: "/rules/:id?", name: "rules", component: RuleLibraryView },
    {
      path: "/docs/rules/html/:page([a-z][a-z0-9-]*).html",
      redirect: ({ params, hash }) => ({
        name: "rules",
        params: params.page === "index" ? {} : { id: params.page },
        hash,
      }),
    },
    { path: "/:pathMatch(.*)*", redirect: "/" },
  ],
});
