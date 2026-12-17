import { StorageSerializers, useStorage } from "@vueuse/core";
import { computed, type Ref } from "vue";
import {
  type DesktopTab,
  type DockItem,
  defaultDesktopPins,
  desktopPinsKey,
  dockApps,
  dockItems,
  findApp,
  taskbarOrder,
  validPins,
} from "@/components/desktop/desktopApps";

export function useDesktopDock(tabs: Ref<DesktopTab[]>) {
  const favorites = useStorage(desktopPinsKey, defaultDesktopPins);
  const savedPins = useStorage<string[] | null>("ranxin:v5:dock:pins:1", null, undefined, {
    serializer: StorageSerializers.object,
    writeDefaults: false,
  });
  const pins = computed(() => validPins(savedPins.value ?? favorites.value));
  const running = computed(() => dockApps(tabs.value));
  const runningOrder = computed<string[]>((prior) =>
    taskbarOrder(prior ?? [], [...running.value.keys()]),
  );
  const items = computed(() => dockItems(pins.value, runningOrder.value, running.value));

  function togglePin(item: DockItem) {
    if (!findApp(item.app.path)) return;
    savedPins.value = item.pinned
      ? pins.value.filter((path) => path !== item.app.path)
      : [...pins.value, item.app.path];
  }

  return { items, togglePin };
}
