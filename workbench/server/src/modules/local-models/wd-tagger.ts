import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { InferenceSession, Tensor } from "onnxruntime-node";
import sharp from "sharp";

type Tag = { name: string; category: string };
type Score = { tag: string; score: number };
const size = 448;
const white = { r: 255, g: 255, b: 255 };

async function readTags(directory: string): Promise<Tag[]> {
  const content = await readFile(join(directory, "selected_tags.csv"), "utf8");
  const [header, ...rows] = content.trimEnd().split(/\r?\n/);
  if (header !== "tag_id,name,category,count") throw new Error("WD 标签索引格式不正确");
  return rows.map((row) => {
    const match = /^\d+,(?:"((?:""|[^"])*)"|([^,]+)),([049]),\d+$/.exec(row);
    if (!match) throw new Error("WD 标签索引存在无效行");
    return { name: match[1]?.replaceAll('""', '"') ?? match[2] ?? "", category: match[3] ?? "" };
  });
}

export async function createWdTagger(directory: string, provider: "cpu" | "dml", threads = 10) {
  const tags = await readTags(directory);
  const session = await InferenceSession.create(join(directory, "model.onnx"), {
    executionProviders: [provider],
    executionMode: "sequential",
    intraOpNumThreads: threads,
    enableMemPattern: provider === "cpu",
  });
  const input = session.inputNames[0];
  const output = session.outputNames[0];
  if (!input || !output) {
    await session.release();
    throw new Error("WD 模型缺少输入或输出");
  }
  return {
    async infer(bytes: Uint8Array) {
      const image = sharp(bytes, { limitInputPixels: 36_000_000 });
      const { format } = await image.metadata();
      if (format !== "jpeg" && format !== "png" && format !== "webp") {
        throw new Error("图片格式不受支持");
      }
      const rgb = await image
        .flatten({ background: white })
        .toColourspace("srgb")
        .resize(size, size, { fit: "contain", background: white, kernel: "cubic" })
        .removeAlpha()
        .raw()
        .toBuffer();
      const bgr = new Float32Array(rgb.length);
      for (let i = 0; i < rgb.length; i += 3) {
        bgr[i] = rgb[i + 2] ?? 0;
        bgr[i + 1] = rgb[i + 1] ?? 0;
        bgr[i + 2] = rgb[i] ?? 0;
      }
      const result = await session.run({ [input]: new Tensor("float32", bgr, [1, size, size, 3]) });
      const values = result[output]?.data;
      if (!(values instanceof Float32Array) || values.length !== tags.length)
        throw new Error("WD 模型输出和标签索引不匹配");
      const groups: { rating: Score[]; general: Score[]; characters: Score[] } = {
        rating: [],
        general: [],
        characters: [],
      };
      for (const [index, tag] of tags.entries()) {
        const score = values[index] ?? 0;
        if (!Number.isFinite(score)) continue;
        const hit = { tag: tag.name, score: Math.round(score * 10_000) / 10_000 };
        if (tag.category === "9") groups.rating.push(hit);
        else if (tag.category === "4" && score >= 0.85) groups.characters.push(hit);
        else if (tag.category === "0" && score >= 0.35) groups.general.push(hit);
      }
      for (const group of Object.values(groups)) group.sort((a, b) => b.score - a.score);
      return groups;
    },
    close: () => session.release(),
  };
}
