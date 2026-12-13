import { useRoute } from "vue-router";
import { layouts, TLayoutKey } from "@/layouts";

export default defineComponent({
  name: "App",
  setup() {
    const route = useRoute();
    const layout = route.meta.layout as TLayoutKey;

    return () => h(layouts[layout]);
  },
});
