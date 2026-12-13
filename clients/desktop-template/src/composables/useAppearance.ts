import { createSharedComposable, useColorMode } from "@vueuse/core";

export const useAppearance = createSharedComposable(() => {
  const mode = useColorMode({ storageKey: "appearance" });
  return { mode, preference: mode.store };
});
