export const galleryLimits = [10, 20, 40, 60, 100] as const;
export const thumbnailBatchSize = 20;

export interface GalleryPost {
  id: number;
  tags: string;
  score: number;
  rating: string;
  width: number;
  height: number;
  source: string;
  thumb: string;
  sample: string;
  original: string;
  fileSize?: number;
}
