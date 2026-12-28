import { shallowRef } from "vue";
import type { ScreenshotRequest } from "@/tools/GilbertObfuscator/screenshot.worker";
import type { Candidate, Region } from "@/tools/GilbertObfuscator/screenshotRecovery";

export type PreviewTarget = {
  key: string;
  plan: Candidate["plan"];
  region: Region;
  repair: boolean;
};
export type PreviewRender = Extract<ScreenshotRequest, { type: "background-preview" }>;

const CACHE_LIMIT = 5;
const CACHE_BYTES = 96 * 1024 * 1024;

/** 缓存只留当前视图附近的全尺寸图；后台同时最多预热一张。 */
export function useScreenshotPreviews(post: (request: PreviewRender) => void) {
  const cache = new Map<string, ImageData>();
  const comparisonImage = shallowRef<ImageData | null>(null);
  const comparisonBusy = shallowRef(false);
  const comparisonError = shallowRef(false);
  let compareKey: string | undefined;
  let latestId = 0;
  let compareId = 0;
  let pending: { id: number; key: string } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let next: PreviewTarget[] = [];

  function get(key: string) {
    const image = cache.get(key);
    if (image) {
      cache.delete(key);
      cache.set(key, image);
    }
    return image;
  }

  function put(key: string, image: ImageData) {
    cache.delete(key);
    cache.set(key, image);
    let bytes = [...cache.values()].reduce((sum, value) => sum + value.data.byteLength, 0);
    for (const [id, value] of cache) {
      if (cache.size <= CACHE_LIMIT && bytes <= CACHE_BYTES) break;
      cache.delete(id);
      bytes -= value.data.byteLength;
    }
  }

  function pump() {
    if (timer !== undefined || pending || !next.length) return;
    timer = setTimeout(() => {
      timer = undefined;
      const target = next.shift();
      if (!target) return;
      if (get(target.key)) {
        pump();
        return;
      }
      const id = ++latestId;
      pending = { id, key: target.key };
      post({ ...target, type: "background-preview", id, purpose: "warm" });
    }, 120);
  }

  function haltWarm() {
    next = [];
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }

  function warm(targets: PreviewTarget[]) {
    haltWarm();
    next = targets.filter((target) => target.key !== pending?.key && !cache.has(target.key));
    pump();
  }

  function compare(target: PreviewTarget | null, saved?: ImageData | null) {
    compareId = ++latestId;
    compareKey = target?.key;
    comparisonError.value = false;
    comparisonImage.value = target ? (saved ?? get(target.key) ?? null) : null;
    comparisonBusy.value = Boolean(target && !comparisonImage.value);
    if (target && comparisonBusy.value && pending?.key !== target.key)
      post({ ...target, type: "background-preview", id: compareId, purpose: "compare" });
  }

  function finishWarm(id: number, key: string, image: ImageData | null) {
    if (pending?.id !== id || pending.key !== key) return false;
    pending = undefined;
    if (image) put(key, image);
    if (compareKey === key && comparisonBusy.value) {
      comparisonImage.value = image;
      comparisonError.value = !image;
      comparisonBusy.value = false;
    }
    pump();
    return true;
  }

  function finishComparison(id: number, key: string, image: ImageData | null) {
    if (id !== compareId || key !== compareKey) return;
    if (image) put(key, image);
    comparisonImage.value = image;
    comparisonError.value = !image;
    comparisonBusy.value = false;
  }

  function reset() {
    haltWarm();
    pending = undefined;
    cache.clear();
    compare(null);
  }

  return {
    get,
    put,
    warm,
    haltWarm,
    reset,
    isWarming: (key: string) => pending?.key === key,
    compare,
    finishWarm,
    finishComparison,
    comparisonImage,
    comparisonBusy,
    comparisonError,
  };
}
