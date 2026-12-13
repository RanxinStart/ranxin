/**
 * @description 为Promise添加超时功能和加载状态
 * @param promise 原始Promise
 * @param timeout 超时时间
 * @returns 包含Promise和loading状态的对象
 */
export function usePromiseTimeout<T = any>(
  promise: Promise<T>,
  timeout: number
) {
  const loading = ref(false);
  loading.value = true;

  const mainPromise = promise;
  mainPromise.finally(() => {
    loading.value = false;
  });

  const promiseRace = Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      setTimeout(() => {
        reject(new Error("Promise timeout"));
      }, timeout);
    }),
  ]);

  return {
    promise: promiseRace,
    loading,
  };
}
