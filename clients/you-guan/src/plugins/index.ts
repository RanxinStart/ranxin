import { App } from "vue";
// 引入路由插件
import { router } from "./router";
// 引入i18n插件
import { i18n } from "./i18n";
// 引入dayjs插件
import "./dayjs";
// 引入全局样式
import "@/assets/style";
// 引入权限插件
import "./permission";
// 引入预加载内容
import "./preload";

export function installPlugin(app: App) {
  app.use(router);
  app.use(i18n);
}
