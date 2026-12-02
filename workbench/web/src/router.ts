import { createRouter, createWebHistory } from "vue-router";
import ProjectView from "@/views/ProjectView.vue";
import WorkbenchView from "@/views/WorkbenchView.vue";

export default createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", name: "workbench", components: { catalog: WorkbenchView } },
    {
      path: "/projects/:id",
      name: "project",
      components: { default: ProjectView, catalog: WorkbenchView },
    },
    { path: "/:pathMatch(.*)*", redirect: "/" },
  ],
});
