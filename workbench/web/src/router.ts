import { createRouter, createWebHistory } from "vue-router";
import ProjectView from "@/views/ProjectView.vue";

export default createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", name: "workbench", component: ProjectView },
    { path: "/projects/:id", name: "project", component: ProjectView },
    { path: "/:pathMatch(.*)*", redirect: "/" },
  ],
});
