import App from "./App.vue";
import { createApp } from "vue";
import { installPlugin } from "@/plugins";
import { initPrivacyMode } from "@/utils/privacy";
// import { debugPath, debugPermission } from "./utils/debug";

const app = createApp(App);

installPlugin(app);

// 隐私模式要在首屏图片加载前就位；失败不影响启动（默认关闭）
void initPrivacyMode();

app.mount("#app");

// debugPath();
// debugPermission();
