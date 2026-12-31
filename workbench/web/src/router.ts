import {
  createMemoryHistory,
  createRouter,
  createWebHistory,
  type RouteRecordRaw,
} from "vue-router";
import { canonicalProjectPath } from "@/lib/projectNavigation";
import DesktopV5 from "@/views/DesktopV5.vue";
import ProjectView from "@/views/ProjectView.vue";
import RuleLibraryView from "@/views/RuleLibraryView.vue";
import WorkbenchView from "@/views/WorkbenchView.vue";

const routes: RouteRecordRaw[] = [
  {
    path: "/reference-cases",
    name: "referenceCases",
    component: () => import("@/views/ReferenceCasesView.vue"),
  },
  {
    path: "/skill-library",
    name: "skillLibrary",
    component: () => import("@/views/SkillLibraryView.vue"),
  },
  {
    path: "/component-lab",
    name: "componentLab",
    component: () => import("@/views/ComponentLabView.vue"),
  },
  { path: "/registry", name: "registry", redirect: (to) => canonicalProjectPath(to.fullPath) },
  { path: "/settings", name: "settings", component: () => import("@/views/SettingsView.vue") },
  { path: "/map", name: "map", component: () => import("@/views/MapView.vue") },
  {
    path: "/",
    name: "desktop",
    component: DesktopV5,
  },
  { path: "/overview", name: "home", component: () => import("@/views/HomeView.vue") },
  { path: "/baselines", name: "baselines", component: () => import("@/views/BaselinesView.vue") },
  { path: "/git", name: "git", component: () => import("@/views/GitView.vue") },
  {
    path: "/html/:preview",
    name: "htmlPreview",
    component: () => import("@/views/HtmlPreviewView.vue"),
  },
  { path: "/browser", name: "browser", component: () => import("@/views/BrowserView.vue") },
  { path: "/video", name: "video", component: () => import("@/views/MediaViewerView.vue") },
  { path: "/images", name: "images", component: () => import("@/views/MediaViewerView.vue") },
  { path: "/yande", name: "yande", component: () => import("@/views/YandeView.vue") },
  { path: "/text", name: "text", component: () => import("@/views/TextViewerView.vue") },
  {
    path: "/services",
    name: "services",
    component: () => import("@/views/ServicesView.vue"),
  },
  {
    path: "/services/manage/:id([a-z0-9-]+)",
    name: "externalService",
    component: () => import("@/views/ExternalServiceView.vue"),
  },
  { path: "/jobs", name: "jobs", component: () => import("@/views/JobsView.vue") },
  {
    path: "/automation",
    name: "automation",
    component: () => import("@/views/AutomationView.vue"),
  },
  { path: "/health", name: "health", component: () => import("@/views/MapView.vue") },
  { path: "/studio", name: "workbench", components: { catalog: WorkbenchView } },
  {
    path: "/resource-monitor",
    name: "resource-monitor",
    component: () => import("@/views/ResourceMonitorView.vue"),
  },
  {
    path: "/local-models",
    name: "local-models",
    component: () => import("@/views/LocalModelsView.vue"),
  },
  {
    path: "/projects/:id",
    name: "project",
    component: ProjectView,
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
];
export function paneRouter() {
  return createRouter({ history: createMemoryHistory(), routes });
}
export default createRouter({ history: createWebHistory(), routes });
