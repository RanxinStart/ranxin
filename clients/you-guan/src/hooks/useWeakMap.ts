// 辅助类型：推断函数返回类型
export function useWeakMap<T extends object, R, Fn = (key: T) => R>(
  setFn: Fn,
): {
  getValue: Fn;
  delValue: (key: T) => void;
  hasValue: (key: T) => boolean;
};
export function useWeakMap<T extends object, R, Fn = (key: T) => Promise<R>>(
  setFn: Fn,
): {
  getValue: Fn;
  delValue: (key: T) => void;
  hasValue: (key: T) => boolean;
};
export function useWeakMap<
  T extends object,
  R,
  Fn extends (key: T) => R | Promise<R> = (key: T) => R | Promise<R>,
>(
  setFn: Fn,
): {
  getValue: Fn;
  delValue: (key: T) => void;
  hasValue: (key: T) => boolean;
} {
  const map = new WeakMap<T, R | Promise<R>>();
  // 获取缓存值，若不存在则先调用 setValue 缓存
  function getValue(key: T): R | Promise<R> {
    if (!map.has(key)) map.set(key, setFn(key));
    return map.get(key)!;
  }
  return {
    getValue: getValue as Fn,
    delValue(key: T) {
      map.delete(key);
    },
    hasValue(key: T) {
      return map.has(key);
    },
  };
}
