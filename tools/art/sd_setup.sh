#!/usr/bin/env bash
# Get stable-diffusion.cpp and FLUX.1 schnell (Apache 2.0) to make stills on CPU.
set -euo pipefail
M=/mnt/sd; sudo mkdir -p $M && sudo chown "$USER" $M; cd $M
gh release view -R leejet/stable-diffusion.cpp --json assets --jq '.assets[].name' | tee assets.txt
A=$(grep -i 'linux' assets.txt | grep -i 'x86_64\|x64' | grep -iv 'vulkan\|cuda\|rocm\|hip\|sycl\|opencl\|musa' | grep -i 'avx2' | head -1 || true)
[ -z "$A" ] && A=$(grep -i 'linux' assets.txt | grep -iv 'vulkan\|cuda\|rocm\|hip\|sycl\|opencl\|musa\|arm\|aarch' | head -1)
echo "binary: $A"
gh release download -R leejet/stable-diffusion.cpp -p "$A" -D bin
cd bin && (unzip -q ./*.zip 2>/dev/null || tar xf ./*.tar* ) && cd ..
SD=$(find bin -type f -name 'sd-cli' -o -type f -name 'sd' | head -1); chmod +x "$SD"; echo "SD=$M/$SD" >> "$GITHUB_ENV"
LD=$(dirname "$M/$SD"); echo "LD_LIBRARY_PATH=$LD:${LD_LIBRARY_PATH:-}" >> "$GITHUB_ENV"
python - <<'PY'
import os, fnmatch
from huggingface_hub import list_repo_files, hf_hub_download
T = os.environ.get('HF_TOKEN')
def get(repo, pats, name):
    files = list_repo_files(repo, token=T)
    for p in pats:
        m = [f for f in files if fnmatch.fnmatch(f.lower(), p)]
        if m:
            path = hf_hub_download(repo, m[0], token=T, local_dir='/mnt/sd/m')
            print(name, '<-', repo, m[0])
            open(os.environ['GITHUB_ENV'], 'a').write(f'{name}={path}\n'); return
    raise SystemExit(f'no file for {name} in {repo}: {files[:40]}')
if os.environ.get('MODE') == 'wan':  # FastWan 2.2 TI2V 5B (Apache 2.0), image to video
    get('FastVideo/FastWan2.2-TI2V-5B-FullAttn-Diffusers', ['transformer/diffusion_pytorch_model.safetensors'], 'SD_WAN')
    get('Comfy-Org/Wan_2.2_ComfyUI_Repackaged', ['split_files/vae/wan2.2_vae.safetensors'], 'SD_WVAE')
    get('city96/umt5-xxl-encoder-gguf', ['*q5_k_m*.gguf', '*q4_k_m*.gguf'], 'SD_UMT5')
else:  # FLUX.1 schnell (Apache 2.0), stills
    get('leejet/FLUX.1-schnell-gguf', ['*q4_k*.gguf', '*q4_0*.gguf'], 'SD_FLUX')
    get('city96/t5-v1_1-xxl-encoder-gguf', ['*q5_k_m*.gguf', '*q4_k_m*.gguf'], 'SD_T5')
    get('comfyanonymous/flux_text_encoders', ['clip_l.safetensors'], 'SD_CLIP')
    get('black-forest-labs/FLUX.1-schnell', ['ae.safetensors'], 'SD_VAE')
PY
df -h /mnt | tail -1
if [ "${MODE:-}" = wan ]; then  # tiny Wan 2.2 decoder (MIT, madebyollin/taehv): full VAE decode takes 2+ hours on CPU
  curl -fsSL -o /mnt/sd/m/taew2_2.safetensors https://raw.githubusercontent.com/madebyollin/taehv/main/safetensors/taew2_2.safetensors
  echo "SD_TAE=/mnt/sd/m/taew2_2.safetensors" >> "$GITHUB_ENV"
fi
