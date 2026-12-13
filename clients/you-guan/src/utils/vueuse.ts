import { useMouse } from "@vueuse/core";

const { x, y } = useMouse({
  touch: false,
});

export function getMousePosition() {
  return {
    x: x.value,
    y: y.value,
  };
}
