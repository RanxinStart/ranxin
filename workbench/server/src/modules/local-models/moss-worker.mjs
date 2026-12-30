// Run blocking FFI on an isolated Bun process so the HTTP queue stays responsive.
import { dlopen, toArrayBuffer } from "bun:ffi";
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
  const prompt = (await Bun.stdin.text()).trim();
  if (!prompt || prompt.includes("\0")) throw new Error("invalid prompt");
  check(sd.sd_opt_set_string(options, c("prompt"), c(prompt)), "prompt");
  for (const [key, value] of Object.entries({
    width: 1024,
    height: 576,
    seed: 42,
    "sample.steps": 50,
  }))
    check(sd.sd_opt_set_int(options, c(key), BigInt(value)), key);
  check(sd.sd_opt_set_float(options, c("sample.guidance.txt_cfg"), 3), "cfg");
  check(sd.sd_ctx_create(ctxOptions, ctx), "context");
  check(sd.sd_generate_image(ptr(ctx), options, result), "generate");
  const image = sd.sd_result_get_image(ptr(result), 0n);
  if (!image || sd.sd_tensor_type(image) !== 1) throw new Error("invalid image");
  const [channels, width, height] = [0n, 1n, 2n].map((axis) =>
    Number(sd.sd_tensor_dim(image, axis)),
  );
  const size = Number(sd.sd_tensor_byte_size(image));
  if (
    width !== 1024 ||
    height !== 576 ||
    ![3, 4].includes(channels) ||
    size !== width * height * channels
  )
    throw new Error("unexpected tensor shape");
  const pixels = Buffer.from(toArrayBuffer(sd.sd_tensor_data(image), 0, size));
  await sharp(pixels, { raw: { width, height, channels } }).png().toFile(output);
} finally {
  if (ptr(result)) sd.sd_result_free(ptr(result));
  if (ptr(ctx)) sd.sd_ctx_free(ptr(ctx));
  sd.sd_opt_free(options);
  sd.sd_opt_free(ctxOptions);
}
