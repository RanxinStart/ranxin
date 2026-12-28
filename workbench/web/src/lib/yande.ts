import { type GalleryPost, thumbnailBatchSize } from "../../../shared/yande";

// 一页的元数据只查询一次。上一批的每个位置都有结果后，才给下一批设置 src。
export function thumbnailQueue(posts: GalleryPost[]) {
  const pending = new Set<number>();
  let end = 0;
  function advance() {
    while (!pending.size && end < posts.length) {
      const start = end;
      end = Math.min(start + thumbnailBatchSize, posts.length);
      for (let i = start; i < end; i++) {
        if (posts[i]?.thumb) pending.add(i);
      }
    }
    return end;
  }
  return {
    get waiting() {
      return pending.size;
    },
    get unfinished() {
      return [...pending];
    },
    first: advance(),
    settle(index: number) {
      if (!pending.delete(index)) return end;
      return advance();
    },
  };
}

export function previewURL(post: GalleryPost) {
  return [post.sample, post.thumb].find((url) => url && url !== post.original) || "";
}

export const comparisonOffsets = [-3, -2, -1, 0, 1, 2, 3] as const;
export function comparisonDragOffset(
  initial: number,
  distance: number,
  step: number,
  min: number,
  max: number,
) {
  const rounded = Math.sign(distance) * Math.floor(Math.abs(distance) / step + 0.5);
  return Math.min(max, Math.max(min, initial + rounded));
}
export function comparisonPost(posts: GalleryPost[], index: number, offset: number) {
  return Number.isInteger(offset) && offset !== 0 && Math.abs(offset) <= 3
    ? posts[index + offset]
    : undefined;
}

export function comparisonImage(
  post: GalleryPost | undefined,
  quality: "original" | "sample" | "thumb",
) {
  if (!post) return "";
  return post[quality] || "";
}

export interface Transform {
  scale: number;
  x: number;
  y: number;
}

export function fitImage(width: number, height: number, w: number, h: number): Transform {
  return { scale: width && height && w && h ? Math.min(w / width, h / height) : 1, x: 0, y: 0 };
}

// 锚点是指针相对画布中心的位置。缩放后仍指向同一像素。
export function zoomAt(view: Transform, factor: number, x = 0, y = 0): Transform {
  const scale = Math.min(16, Math.max(0.01, view.scale * factor));
  const ratio = scale / view.scale;
  return { scale, x: x + (view.x - x) * ratio, y: y + (view.y - y) * ratio };
}
