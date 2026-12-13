type TUsePromiseOptions = {
  timeout?: number;
  timeoutError?: Error;
};

/**
 * @description 创建一个可控制状态的Promise对象
 * @param options 配置选项，包含超时时间和超时错误信息
 * @returns 包含Promise、resolve、reject和loading状态的对象
 */
export function usePromise<T = any>(options: TUsePromiseOptions = {}) {
  const { timeout, timeoutError = new Error("Promise timeout") } = options;

  // 使用显式类型声明避免空函数初始化
  let resolveFn: (value: T) => void;
  let rejectFn: (reason?: any) => void;
  let timeoutId: number | null = null;
  let loading = ref(false);

  // 主Promise
  const mainPromise = new Promise<T>((resolve, reject) => {
    resolveFn = resolve;
    rejectFn = reject;
    loading.value = true;
  });
  const promises = [mainPromise];

  // 条件创建超时Promise
  if (typeof timeout === "number") {
    const timeoutPromise = new Promise<T>((_, reject) => {
      timeoutId = setTimeout(() => {
        timeoutId = null;
        reject(timeoutError);
      }, timeout);
    });
    promises.push(timeoutPromise);
  }

  const racePromise = Promise.race(promises);
  racePromise.finally(() => {
    loading.value = false;
  });

  // 清理超时定时器的封装函数
  const cleanup = () => {
    if (timeoutId) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }
  };

  return {
    promise: racePromise,
    resolve: (value: T) => {
      cleanup();
      resolveFn(value);
    },
    reject: (reason?: any) => {
      cleanup();
      rejectFn(reason);
    },
    loading,
  };
}

/*
 * Demo 1: 带超时的点餐承诺
 * 场景：用户在5秒内没有点完菜，系统自动拒绝订单。
 */
/**
// 创建带5秒超时的点餐承诺
const { promise, resolve, reject } = usePromise({ timeout: 5000 });

// 厨师开始做菜（异步操作）
promise.then(food => console.log("享用:", food))
       .catch(err => console.log("失败:", err));

// 服务员可以随时通知结果：
// resolve("牛排")  - 上菜成功
// reject("烧焦了") - 做菜失败
*/
