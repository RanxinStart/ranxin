import { createI18n } from "vue-i18n";
import zhCN from "@/locales/zh-CN";
import enUS from "@/locales/en-US";

export enum LocaleName {
  ZhCN = "zh-CN",
  EnUS = "en-US",
}

export function setLocale(localeName: LocaleName) {
  i18n.global.locale = localeName;
}

export const i18n = createI18n({
  locale: LocaleName.ZhCN,
  messages: {
    [LocaleName.ZhCN]: zhCN,
    [LocaleName.EnUS]: enUS,
  },
});
