"""One offline MOSS-Image job. Stdout is reserved for PNG bytes."""
import hashlib
import io
import os
from pathlib import Path
import sys
import types

os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1")
import torch
import accelerate
from diffusers import AutoencoderKLFlux2
from transformers import Qwen2Tokenizer, Qwen3_5Model

if not torch.cuda.is_available() or not torch.cuda.is_bf16_supported():
    sys.exit(2)
if sys.argv[1] == "--check":
    sys.exit(0)

root = Path(sys.argv[1])
source = (root / "pipeline_moss_image.py").read_bytes()
if hashlib.sha256(source).hexdigest() != sys.argv[2]:
    sys.exit(3)
# Only load the pinned implementation, never import from the writable model folder.
module = types.ModuleType("pipeline_moss_image")
module.__file__ = str(root / "pipeline_moss_image.py")
sys.modules[module.__name__] = module
exec(compile(source, module.__file__, "exec"), module.__dict__)
weights = dict(local_files_only=True, use_safetensors=True)
pipe = module.MOSSImagePipeline(
    transformer=module.MOSSImageTransformer.from_pretrained(
        root / "transformer", torch_dtype=torch.bfloat16, **weights),
    scheduler=module.MOSSImageScheduler.from_pretrained(root / "scheduler", local_files_only=True),
    text_encoder=Qwen3_5Model.from_pretrained(
        root / "text_encoder", dtype=torch.bfloat16, **weights).eval(),
    tokenizer=Qwen2Tokenizer.from_pretrained(root / "tokenizer", local_files_only=True),
    vae=AutoencoderKLFlux2.from_pretrained(root / "vae", torch_dtype=torch.float32, **weights),
)
pipe.enable_sequential_cpu_offload()
pipe.set_progress_bar_config(disable=True)
prompt = sys.stdin.buffer.read().decode("utf-8").strip()
with torch.inference_mode():
    image = pipe(prompt, height=576, width=1024, num_inference_steps=50,
                 guidance_scale=3.0, uncond_skip_layers=[22],
                 generator=torch.Generator("cpu").manual_seed(42)).images[0]
buffer = io.BytesIO()
image.save(buffer, format="PNG")
sys.stdout.buffer.write(buffer.getvalue())
