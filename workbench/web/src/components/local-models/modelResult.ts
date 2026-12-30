import { type Ref, shallowRef, watch } from "vue";

export function modelResultName(model: string, id: string, extension: string) {
  const token = id.slice(0, 8).replace(/[^a-zA-Z0-9_-]/g, "");
  return `${model}-${token || "output"}.${extension}`;
}

export function useModelImageUrl(image: Readonly<Ref<Blob | undefined>>) {
  const url = shallowRef("");
  watch(
    image,
    (blob, _, cleanup) => {
      url.value = blob ? URL.createObjectURL(blob) : "";
      const current = url.value;
      cleanup(() => {
        if (current) URL.revokeObjectURL(current);
      });
    },
    { immediate: true },
  );
  return url;
}
