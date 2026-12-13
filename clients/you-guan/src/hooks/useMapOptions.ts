export function useMapOptions(
  map = new Map<string, AnyObject>(),
  key = "value"
) {
  const options = ref<AnyObject[]>([]);

  function updateOptions() {
    options.value = [];
    map.forEach((mapValue, mapKey) => {
      options.value.push({
        ...mapValue,
        [key]: mapKey,
      });
    });
  }

  return {
    map: {
      ...map,
      set(key: string, value: AnyObject) {
        map.set(key, value);
        updateOptions();
      },
      delete(key: string) {
        map.delete(key);
        updateOptions();
      },
      clear() {
        map.clear();
        updateOptions();
      },
    },
    options,
  };
}
