import {
  defineComponent,
  h,
  onUnmounted,
  shallowRef,
  type Component,
} from "vue";
import {
  DEFAULT_VIEW_ID,
  getPopupMap,
  onChangePopupComponent,
  registerView,
  settleViewPopups,
  unregisterView,
} from "./utils/popupComponent";

const FunctionGenView = defineComponent({
  name: "FunctionGenView",
  props: {
    viewId: {
      type: String,
      default: DEFAULT_VIEW_ID,
    },
  },
  setup(props) {
    const mountComponentList = shallowRef<{ key: symbol; component: Component }[]>(
      [],
    );
    const accepted = registerView(props.viewId);

    if (accepted) {
      const sync = (map: Map<symbol, { mountComponent: Component | object }>) => {
        mountComponentList.value = Array.from(map.entries()).map(
          ([key, item]) => ({ key, component: item.mountComponent as Component }),
        );
      };
      sync(getPopupMap(props.viewId) as never);
      const off = onChangePopupComponent((map) => sync(map as never), props.viewId);

      onUnmounted(() => {
        off();
        settleViewPopups(props.viewId, "view-unmounted");
        unregisterView(props.viewId);
      });
    }

    return () =>
      h(
        "section",
        { "data-fn-view-id": props.viewId },
        mountComponentList.value.map((item) => h(item.component, { key: item.key })),
      );
  },
});

export { FunctionGenView };
