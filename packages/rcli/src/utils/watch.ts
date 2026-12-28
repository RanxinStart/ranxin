// Lazily wrap plain records and arrays. Keep the original graph free of proxies.
export function deepWatch<T extends object>(target: T, onChange: () => void): T {
  const proxies = new WeakMap<object, object>();
  function wrap(obj: object): object {
    const cached = proxies.get(obj);
    if (cached) return cached;
    const proxy = new Proxy(obj, {
      get(o, key) {
        const value = Reflect.get(o, key);
        if (!Object.hasOwn(o, key) || !value || typeof value !== "object") return value;
        const proto = Object.getPrototypeOf(value);
        return Array.isArray(value) || proto === Object.prototype || proto === null
          ? wrap(value)
          : value;
      },
      set(o, key, value) {
        const changed = !Object.hasOwn(o, key) || !Object.is(Reflect.get(o, key), value);
        const ok = Reflect.set(o, key, value);
        if (ok && changed) onChange();
        return ok;
      },
      deleteProperty(o, key) {
        const had = Object.hasOwn(o, key);
        const ok = Reflect.deleteProperty(o, key);
        if (had && ok) onChange();
        return ok;
      },
    });
    proxies.set(obj, proxy);
    return proxy;
  }
  return wrap(target) as T;
}
