// 检查值是否为对象类型（包括普通对象和数组，排除null）
const isObject = (val: any): val is Record<string, any> | any[] => {
  return val instanceof Object;
};

// 深度代理函数，用于监听对象和数组的变化
export function deepWatch<T extends object>(
  target: T,
  onChange?: (oldValue: any, newValue: any) => void
): T {
  // 存储被代理过的对象，避免循环引用
  const proxyMap = new WeakMap<object, any>();

  // 创建代理的核心函数
  const createProxy = (obj: any): any => {
    // 如果已经代理过，直接返回
    if (proxyMap.has(obj)) {
      return proxyMap.get(obj);
    }

    // 创建代理
    const proxy = new Proxy(obj, {
      set(target: any, key: string, newValue: any) {
        const oldValue = target[key];

        // 先设值
        const result = Reflect.set(target, key, newValue);

        // 只有值发生变化时才触发回调
        if (oldValue !== newValue) {
          // 代理新值
          if (isObject(newValue)) {
            target[key] = createProxy(newValue);
          }

          onChange?.(oldValue, newValue);
        }

        return result;
      },

      get(target: any, key: string) {
        const value = Reflect.get(target, key);

        // 跳过原型等内置对象，避免破坏数组/对象方法的内部行为
        if (
          typeof key === "symbol" ||
          key === "prototype" ||
          key === "constructor" ||
          key === "__proto__"
        ) {
          return value;
        }

        // 如果是对象或数组，递归代理
        // 采用"懒代理"方式，只在访问时才代理嵌套对象，提高性能
        if (isObject(value)) {
          return createProxy(value);
        }

        return value;
      },
    });

    // 存储代理映射
    proxyMap.set(obj, proxy);
    return proxy;
  };

  // 创建并返回根代理
  return createProxy(target);
}
