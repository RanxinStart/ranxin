// 画布是实际采样的尺寸，不是显示比例，也不对产物裁剪或放大。
// OpenMOSS 官方示例提供以下七种比例；本地以 16 像素为单位，限制到 1 Mi 像素。
export const mossRatios = ["9:16", "2:3", "3:4", "1:1", "4:3", "3:2", "16:9"] as const;
export type MossRatio = (typeof mossRatios)[number];
export const mossResolutions = [
  { id: "draft", name: "草图", side: 576 },
  { id: "standard", name: "标准", side: 768 },
  { id: "detail", name: "细致", side: 1024 },
] as const;
export type MossResolution = (typeof mossResolutions)[number]["id"];
export type MossCanvasChoice = { resolution: MossResolution; ratio: MossRatio };
export const defaultMossCanvas: MossCanvasChoice = { resolution: "standard", ratio: "16:9" };
export const mossCanvasProtocol = "moss-canvas-v1" as const;

export function resolveMossCanvas(choice: MossCanvasChoice) {
  const tier = mossResolutions.find(({ id }) => id === choice.resolution);
  if (!tier || !mossRatios.includes(choice.ratio)) throw new RangeError("无效的 MOSS 画布规格");
  const [rw, rh] = choice.ratio.split(":").map(Number) as [number, number];
  const unit = Math.floor(tier.side / Math.sqrt(rw * rh) / 16) * 16;
  return { width: rw * unit, height: rh * unit };
}

export function readMossCanvas(params: URLSearchParams) {
  const resolution = params.get("resolution") ?? defaultMossCanvas.resolution;
  const ratio = params.get("ratio") ?? defaultMossCanvas.ratio;
  const tier = mossResolutions.find(({ id }) => id === resolution);
  const shape = mossRatios.find((value) => value === ratio);
  if (!tier || !shape || ["resolution", "ratio"].some((key) => params.getAll(key).length > 1))
    throw new RangeError("不支持的清晰度或画幅比例");
  return resolveMossCanvas({ resolution: tier.id, ratio: shape });
}

export type MossCanvasSize = ReturnType<typeof resolveMossCanvas>;
