import { type InjectionKey, inject, provide, ref } from "vue";

type Titles = {
  get: (id: string) => string | undefined;
  remember: (id: string, title: string) => void;
};
const key: InjectionKey<Titles> = Symbol("studioTitles");

export function provideStudioTitles() {
  const names = ref(new Map<string, string>());
  const titles: Titles = {
    get: (id) => names.value.get(id),
    remember(id, title) {
      if (title.trim()) names.value.set(id, title.trim());
    },
  };
  provide(key, titles);
  return titles;
}

export function useStudioTitles() {
  return inject(key, null);
}
