# Makes game art from tools/art/jobs.json. Skips jobs whose output exists.
# plate: still image -> public/art/<id>.webp
# sprite: still -> short video -> frames -> cut out -> public/art/<id>.webp sheet + .json
import json, os, subprocess, sys, time, urllib.parse, shutil, glob
from pathlib import Path
import requests
from PIL import Image

T = os.environ.get('HF_TOKEN')
OUT, RAW = Path('public/art'), Path('art-raw')
OUT.mkdir(parents=True, exist_ok=True); RAW.mkdir(exist_ok=True)
STYLE = 'photograph, 35mm film, realistic, gritty, high detail, natural grain, dim practical light'
_clients = {}

def space(name):
    from gradio_client import Client
    if name not in _clients: _clients[name] = Client(name, token=T, verbose=False)
    return _clients[name]

def still(job, path):
    p = f"{job['prompt']}, {STYLE}"
    w, h, seed = job.get('w', 1344), job.get('h', 768), job.get('seed', 7)
    for src in job.get('src', ['flux', 'poll']):
        try:
            if src == 'flux':
                img, _ = space('black-forest-labs/FLUX.1-schnell').predict(p, seed, False, w, h, 4, api_name='/infer')
                Image.open(img).convert('RGB').save(path)
            else:
                u = 'https://image.pollinations.ai/prompt/' + urllib.parse.quote(p) + f'?width={w}&height={h}&seed={seed}&nologo=true&model=flux'
                r = requests.get(u, timeout=300); r.raise_for_status()
                path.write_bytes(r.content); Image.open(path).convert('RGB').save(path)
            print('still ok', job['id'], src); return
        except Exception as e:
            print('still fail', job['id'], src, str(e)[:300])
    raise RuntimeError('no still for ' + job['id'])

def video(img, prompt, path):
    from gradio_client import handle_file
    for attempt in range(3):
        try:
            v, _ = space('zerogpu-aoti/wan2-2-fp8da-aoti-faster').predict(
                input_image=handle_file(str(img)), prompt=prompt, steps=6,
                negative_prompt='camera shake, zoom, cut, extra people, text, blurry',
                duration_seconds=3.5, guidance_scale=1, guidance_scale_2=1, seed=7,
                randomize_seed=False, api_name='/generate_video')
            v = v['video'] if isinstance(v, dict) else v
            shutil.copy(v, path); print('video ok', path); return
        except Exception as e:
            print('video fail', attempt, str(e)[:300]); time.sleep(60)
    raise RuntimeError('no video')

def loop(cells):
    # find the stretch that closes into the smoothest loop
    if len(cells) < 12: return cells + cells[-2:0:-1]
    small = [c.resize((32, 64)).convert('LA') for c in cells]
    def diff(a, b): return sum(abs(x[0] - y[0]) + abs(x[1] - y[1]) for x, y in zip(a.getdata(), b.getdata()))
    best = None
    for i in range(len(cells) - 8):
        for j in range(i + 8, min(len(cells), i + 24)):
            d = diff(small[i], small[j])
            if best is None or d < best[0]: best = (d, i, j)
    return cells[best[1]:best[2]]

def sprite(job, raw):
    from rembg import remove, new_session
    img = raw / 'still.png'
    if not img.exists(): still(job, img)
    vid = raw / 'clip.mp4'
    if not vid.exists(): video(img, job['motion'], vid)
    fr = raw / 'f'; fr.mkdir(exist_ok=True)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', str(vid), '-vf', f"fps={job.get('fps', 12)}", str(fr / '%03d.png')], check=True)
    ses = new_session('isnet-general-use')
    cuts = [remove(Image.open(f).convert('RGB'), session=ses) for f in sorted(fr.glob('*.png'))]
    H = job.get('cellh', 512)
    fh = cuts[0].height
    # keep frames where the whole body is in view
    keep = [(c, b) for c in cuts if (b := c.getbbox()) and b[3] < fh - 4 and b[1] > 2]
    cells = []
    for c, b in keep:
        c = c.crop(b); c = c.resize((max(1, round(c.width * H / c.height)), H), Image.LANCZOS); cells.append(c)
    cells = loop(cells)
    W = max(c.width for c in cells)
    sheet = Image.new('RGBA', (W * len(cells), H))
    for i, c in enumerate(cells): sheet.paste(c, (i * W + (W - c.width) // 2, 0))
    sheet.save(OUT / f"{job['id']}.webp", quality=82, method=6)
    (OUT / f"{job['id']}.json").write_text(json.dumps({'frames': len(cells), 'w': W, 'h': H, 'fps': job.get('fps', 12)}))

jobs = json.loads(Path('tools/art/jobs.json').read_text())
bad = 0
for job in jobs:
    out = OUT / f"{job['id']}.webp"
    if out.exists(): continue
    raw = RAW / job['id']; raw.mkdir(exist_ok=True)
    try:
        if job['kind'] == 'plate':
            p = raw / 'still.png'; still(job, p)
            Image.open(p).save(out, quality=86, method=6)
        else:
            sprite(job, raw)
    except Exception as e:
        bad += 1; print('JOB FAIL', job['id'], str(e)[:300])
print('done, failed:', bad)
