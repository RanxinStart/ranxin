import type { App, Plugin } from "vue";

export const pluginList = new Set<Plugin>();
export function setPlugin(plugin: Plugin) {
  if (pluginList.has(plugin)) {
    return;
  }
  pluginList.add(plugin);
}
export function installPlugins(app: App) {
  pluginList.forEach((plugin) => {
    app.use(plugin);
  });
}
