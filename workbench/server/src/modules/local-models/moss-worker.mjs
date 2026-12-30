// Run blocking FFI on an isolated Bun process so the HTTP queue stays responsive.

import { CString, dlopen, JSCallback, read, toArrayBuffer } from "bun:ffi";
import { writeSync } from "node:fs";
import { setPriority } from "node:os";
import { join } from "node:path";
import sharp from "sharp";

const [lib, directory, output] = process.argv.slice(2);
const c = (s) => Buffer.from(s + "\0");
const gg = dlopen(join(lib, "ggml.dll"), {
  ggml_backend_load_all_from_path: { args: ["ptr"], returns: "void" },
});
gg.symbols.ggml_backend_load_all_from_path(c(lib));

const p = "ptr",
  i = "i32",
  u = "u64",
  v = "void";
const api = (returns, ...args) => ({ returns, args });
const sd = dlopen(join(lib, "stable-diffusion.dll"), {
  sd_list_devices: api(u, p, u),
  sd_ctx_opt_create: api(p),
  sd_img_gen_opt_create: api(p),
  sd_opt_free: api(v, p),
  sd_opt_set_string: api(i, p, p, p),
  sd_opt_set_int: api(i, p, p, "i64"),
  sd_opt_set_float: api(i, p, p, "f64"),
  sd_ctx_set_progress_callback: api(i, p, p, p, p),
  sd_ctx_create: api(i, p, p),
  sd_ctx_free: api(v, p),
  sd_generate_image: api(i, p, p, p),
  sd_result_free: api(v, p),
  sd_result_get_image: api(p, p, u),
  sd_tensor_type: api(i, p),
  sd_tensor_dim: api("i64", p, u),
  sd_tensor_byte_size: api(u, p),
  sd_tensor_data: api(p, p),
}).symbols;
const devices = Buffer.alloc(4096);
sd.sd_list_devices(devices, 4096n);
if (!devices.toString().includes("CUDA0")) process.exit(12);
if (!output) process.exit(0);
const profile = JSON.parse(process.argv[5]);
const canvas = JSON.parse(process.argv[6]);
if (
  ![canvas.width, canvas.height].every((n) => Number.isSafeInteger(n) && n > 0 && n % 16 === 0) ||
  canvas.width * canvas.height > 1024 ** 2
)
  throw new RangeError("invalid MOSS canvas");
setPriority(0, profile.priority);
let started = 0;
// Pinned x64 sd_generation_progress_t: three pointers, then int64 completed/total.
// The synchronous sampling callback runs on this worker's FFI thread.
const progress = new JSCallback(
  (event) => {
    try {
      if (String(new CString(read.ptr(event))) !== "sampling") return;
      const step = Number(read.i64(event, 24)),
        steps = Number(read.i64(event, 32));
      writeSync(1, `STEP ${step} ${steps}\n`);
      if (step > 0 && started && step < steps && profile.duty < 100) {
        const elapsed = performance.now() - started;
        Bun.sleepSync(Math.min(3000, Math.round(elapsed * (100 / profile.duty - 1))));
      }
      started = performance.now();
    } catch {
      /* Never propagate JS errors across the C callback boundary. */
    }
  },
  { args: [p, p], returns: v },
);

function check(status, key) {
  if (status !== 0) throw new Error("MOSS native error " + key + " " + status);
}
const ctxOptions = sd.sd_ctx_opt_create();
const options = sd.sd_img_gen_opt_create();
const ctx = new BigUint64Array(1),
  result = new BigUint64Array(1);
const ptr = (a) => Number(a[0]);
try {
  const paths = {
    diffusion_model_path: "MOSS-Image-SFT-Q6_K.gguf",
    llm_path: "Qwen3.5-9B-Q4_K_M.gguf",
    vae_path: "flux2-vae_small.safetensors",
    tokenizer: "tokenizer.json",
  };
  for (const [key, name] of Object.entries(paths))
    check(sd.sd_opt_set_string(ctxOptions, c(key), c(join(directory, name))), key);
  check(sd.sd_opt_set_string(ctxOptions, c("params_backend"), c("*=cpu")), "params_backend");
  check(sd.sd_opt_set_string(ctxOptions, c("backend"), c("*=CUDA0")), "backend");
  check(
    sd.sd_opt_set_string(ctxOptions, c("max_vram"), c(String(-profile.vram / 1024))),
    "max_vram",
  );
  check(sd.sd_opt_set_int(ctxOptions, c("n_threads"), BigInt(profile.threads)), "threads");
  const prompt = (await Bun.stdin.text()).trim();
  if (!prompt || prompt.includes("\0")) throw new Error("invalid prompt");
  check(sd.sd_opt_set_string(options, c("prompt"), c(prompt)), "prompt");
  for (const [key, value] of Object.entries({
    width: canvas.width,
    height: canvas.height,
    seed: 42,
    "sample.steps": 50,
  }))
    check(sd.sd_opt_set_int(options, c(key), BigInt(value)), key);
  check(sd.sd_opt_set_float(options, c("sample.guidance.txt_cfg"), 3), "cfg");
  check(sd.sd_ctx_create(ctxOptions, ctx), "context");
  check(sd.sd_ctx_set_progress_callback(ptr(ctx), progress.ptr, null, null), "progress");
  check(sd.sd_generate_image(ptr(ctx), options, result), "generate");
  const image = sd.sd_result_get_image(ptr(result), 0n);
  if (!image || sd.sd_tensor_type(image) !== 1) throw new Error("invalid image");
  const [channels, width, height] = [0n, 1n, 2n].map((axis) =>
    Number(sd.sd_tensor_dim(image, axis)),
  );
  const size = Number(sd.sd_tensor_byte_size(image));
  if (
    width !== canvas.width ||
    height !== canvas.height ||
    ![3, 4].includes(channels) ||
    size !== width * height * channels
  )
    throw new Error("unexpected tensor shape");
  const pixels = Buffer.from(toArrayBuffer(sd.sd_tensor_data(image), 0, size));
  await sharp(pixels, { raw: { width, height, channels } }).png().toFile(output);
} finally {
  if (ptr(result)) sd.sd_result_free(ptr(result));
  if (ptr(ctx)) sd.sd_ctx_free(ptr(ctx));
  progress.close();
  sd.sd_opt_free(options);
  sd.sd_opt_free(ctxOptions);
}
