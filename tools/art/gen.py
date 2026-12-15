# Makes game art from tools/art/jobs.json. Skips what already exists.
# plate:  still -> public/art/<id>.webp
# sprite: still (kept in art-src/) -> cut out -> public/art/<id>.webp + .json
#         if a free GPU slot is open: still -> short clip -> frames -> sheet
# Stills are made on this machine's CPU with FLUX.1 schnell (stable-diffusion.cpp).
import json, os, subprocess, sys, time, shutil
from pathlib import Path
from PIL import Image

T = os.environ.get('HF_TOKEN')
OUT, SRC, RAW = Path('public/art'), Path('art-src'), Path('/tmp/art-raw')
for d in (OUT, SRC, RAW): d.mkdir(parents=True, exist_ok=True)
SHARD, NSHARD = int(os.environ.get('SHARD', 0)), int(os.environ.get('NSHARD', 1))
STYLE = 'photograph, 35mm film, realistic, gritty, high detail, natural grain, dim practical light'
ALL = json.loads(Path('tools/art/jobs.json').read_text())
def still_path(job): return (SRC if job['kind'] == 'sprite' else RAW) / f"{job['id']}.png"
def need_still(job):
    if job['kind'] == 'plate': return not (OUT / f"{job['id']}.webp").exists()
    return not still_path(job).exists()
jobs = [j for i, j in enumerate(j for j in ALL if need_still(j)) if i % NSHARD == SHARD]  # spread only what is missing

if '--count' in sys.argv:
    print(sum(need_still(j) for j in jobs)); sys.exit()
if '--todo-anim' in sys.argv:  # sprites that are still cut-outs
    ids = [j['id'] for j in ALL if j['kind'] == 'sprite' and not j.get('nomotion') and (SRC / f"{j['id']}.png").exists()
           and json.loads((OUT / f"{j['id']}.json").read_text() if (OUT / f"{j['id']}.json").exists() else '{"still":true}').get('still')]
    print(json.dumps(ids)); sys.exit()

def still(job, path):
    p = f"{job['prompt']}, {STYLE}"
    w, h = job.get('w', 1024), job.get('h', 1024)
    cmd = [os.environ['SD'], '--diffusion-model', os.environ['SD_FLUX'], '--vae', os.environ['SD_VAE'],
           '--clip_l', os.environ['SD_CLIP'], '--t5xxl', os.environ['SD_T5'], '-p', p,
           '--cfg-scale', '1', '--sampling-method', 'euler', '--steps', str(job.get('steps', 4)),
           '-W', str(w), '-H', str(h), '--seed', str(job.get('seed', 7)), '-t', str(os.cpu_count()),
           '--vae-tiling', '-o', str(path)]
    if job.get('init'): cmd += ['-i', str(SRC / f"{job['init']}.png"), '--strength', str(job.get('strength', 0.6))]  # same person, changed
    t = time.time()
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode or not path.exists():
        print(r.stdout[-1500:], r.stderr[-1500:]); raise RuntimeError('sd failed')
    print('still ok', job['id'], f'{time.time() - t:.0f}s', flush=True)

def video(img, prompt, path):
    from gradio_client import Client, handle_file
    v, _ = Client('zerogpu-aoti/wan2-2-fp8da-aoti-faster', token=T, verbose=False).predict(
        input_image=handle_file(str(img)), prompt=prompt, steps=6,
        negative_prompt='camera shake, zoom, cut, extra people, text, blurry',
        duration_seconds=3.5, guidance_scale=1, guidance_scale_2=1, seed=7,
        randomize_seed=False, api_name='/generate_video')
    shutil.copy(v['video'] if isinstance(v, dict) else v, path)

_ses = None
def cut(im):
    global _ses
    from rembg import remove, new_session
    _ses = _ses or new_session('isnet-general-use')
    return remove(im.convert('RGB'), session=_ses)

def loop(cells):
    # the stretch of frames that closes into the smoothest loop
    if len(cells) < 12: return cells + cells[-2:0:-1]
    small = [c.resize((32, 64)).convert('LA') for c in cells]
    def diff(a, b): return sum(abs(x[0] - y[0]) + abs(x[1] - y[1]) for x, y in zip(a.getdata(), b.getdata()))
    best = min((diff(small[i], small[j]), i, j) for i in range(len(cells) - 8) for j in range(i + 8, min(len(cells), i + 24)))
    return cells[best[1]:best[2]]

def write_sheet(job, cells, fps, is_still):
    # one crop box for all frames, from the solid figure (no faint shadow): no size jumps, true height
    bs = [b for c in cells if (b := c.getchannel('A').point(lambda v: 255 if v > 160 else 0).getbbox())]
    box = (min(b[0] for b in bs), min(b[1] for b in bs), max(b[2] for b in bs), max(b[3] for b in bs))
    cells = [c.crop(box) for c in cells]
    meta = {'frames': len(cells), 'fps': fps, 'still': is_still}
    for H, name in ((job.get('cellh', 768), job['id']), (512, job['id'] + '-sm')):  # -sm for phones
        cs = [c.resize((max(1, round(c.width * H / c.height)), H), Image.LANCZOS) for c in cells]
        W = max(c.width for c in cs); cols = max(1, min(len(cs), 4096 // W))  # grid: phones take 4096 px at most
        rows = -(-len(cs) // cols)
        sheet = Image.new('RGBA', (W * cols, H * rows))
        for i, c in enumerate(cs): sheet.paste(c, ((i % cols) * W + (W - c.width) // 2, (i // cols) * H))
        sheet.save(OUT / f"{name}.webp", quality=86, method=6)
        if name == job['id']: meta.update(w=W, h=H, cols=cols)
        else: meta['sm'] = {'w': W, 'h': H, 'cols': cols}
    (OUT / f"{job['id']}.json").write_text(json.dumps(meta))

_sr = None
def sharpen(im):
    # Real-ESRGAN general x4v3 (BSD-3) on CPU, kept at 2x: the clip decoder is soft
    global _sr
    import torch, torch.nn as nn, numpy as np
    if _sr is None:
        body = [nn.Conv2d(3, 64, 3, 1, 1), nn.PReLU(64)]
        for _ in range(32): body += [nn.Conv2d(64, 64, 3, 1, 1), nn.PReLU(64)]
        _sr = nn.Sequential(*body, nn.Conv2d(64, 48, 3, 1, 1), nn.PixelShuffle(4))
        sd = torch.load(os.environ['SR_MODEL'], map_location='cpu')
        sd = sd.get('params', sd.get('params_ema', sd))
        _sr.load_state_dict({k.replace('body.', ''): v for k, v in sd.items() if k.startswith('body.')}); _sr.eval()
    x = torch.from_numpy(np.asarray(im.convert('RGB'), dtype=np.float32) / 255).permute(2, 0, 1)[None]
    with torch.no_grad():
        y = _sr(x) + nn.functional.interpolate(x, scale_factor=4, mode='nearest')
    y = Image.fromarray((y[0].permute(1, 2, 0).clamp(0, 1).numpy() * 255).round().astype('uint8'))
    return y.resize((im.width * 2, im.height * 2), Image.LANCZOS)

def sprite(job, force=False):
    img = still_path(job)
    meta = OUT / f"{job['id']}.json"
    animated = meta.exists() and not json.loads(meta.read_text()).get('still')
    if animated and not force: return
    vid = RAW / f"{job['id']}.mp4"
    try:
        video(img, job['motion'], vid)
        fr = RAW / job['id']; fr.mkdir(exist_ok=True)
        fps = job.get('fps', 12)
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', str(vid), '-vf', f'fps={fps}', str(fr / '%03d.png')], check=True)
        raw = sorted(fr.glob('*.png'))
        dbg = [Image.open(f).convert('RGB').resize((160, 277)) for f in raw[::max(1, len(raw) // 8)][:8]]  # contact sheet to check the motion
        sheet = Image.new('RGB', (160 * len(dbg), 277)); [sheet.paste(d, (i * 160, 0)) for i, d in enumerate(dbg)]
        sheet.save(OUT / f"dbg-{job['id']}.jpg", quality=70)
        cuts = [cut(sharpen(Image.open(f)) if os.environ.get('SR_MODEL') else Image.open(f)) for f in raw[1:]]  # frame 0 is the input still at another scale
        fh = cuts[0].height
        solid = lambda c: c.getchannel('A').point(lambda v: 255 if v > 160 else 0).getbbox()  # ignore faint shadow
        cells = [c for c in cuts if (b := solid(c)) and b[3] < fh - 2 and (job.get('hang') or b[1] > 2)]
        if len(cells) < 6: raise RuntimeError('figure left the frame')
        write_sheet(job, loop(cells), fps, False); print('clip ok', job['id'], flush=True); return
    except Exception as e:
        print('clip skipped', job['id'], str(e)[:160], flush=True)
        if animated: return  # keep the clip we have
    if not meta.exists(): write_sheet(job, [cut(Image.open(img))], 1, True); print('cut-out ok', job['id'])

def padded(job):
    # the clip model zooms in, so give the figure room: small in a grey frame of the clip's shape
    im = Image.open(still_path(job)).convert('RGB')
    g = sorted(im.getpixel(p) for p in ((4, 4), (im.width - 5, 4), (4, im.height // 2), (im.width - 5, im.height // 2)))[1]
    W, H = 480 * 2, 832 * 2
    k = H / job.get('pad', 1.45) / im.height
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    c = Image.new('RGB', (W, H), g); c.paste(im, ((W - im.width) // 2, (H - im.height) // 2))
    p = RAW / f"{job['id']}-pad.png"; c.save(p); return p

def cpu_clip(job, path):
    # FastWan 2.2 TI2V 5B on this machine's CPU: 3 steps, 480x832, about 25 minutes
    cmd = [os.environ['SD'], '-M', 'vid_gen', '--diffusion-model', os.environ['SD_WAN'], '--type', 'q8_0',
           '--taesd', os.environ['SD_TAE'], '--t5xxl', os.environ['SD_UMT5'], '-i', str(padded(job)),
           '-p', job['motion'], '--sampling-method', 'lcm', '--steps', '3', '--cfg-scale', '1',
           '--sigmas', '1,0.757,0.522,0', '-W', '480', '-H', '832', '--video-frames', str(job.get('frames', 33)),
           '--fps', '16', '-t', str(os.cpu_count()), '-o', str(path), '-s', '7']
    t = time.time(); r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode or not path.exists():
        print(r.stdout[-3000:], r.stderr[-2000:]); raise RuntimeError('clip failed')
    print('cpu clip ok', job['id'], f'{time.time() - t:.0f}s', flush=True)

if '--anim' in sys.argv:  # one sprite, given by id
    job = next(j for j in ALL if j['id'] == sys.argv[-1])
    vid = RAW / f"{job['id']}.avi"; cpu_clip(job, vid)
    video = lambda img, prompt, path: shutil.copy(vid, path)
    sprite(job, force=True); sys.exit()

bad = 0
for job in jobs:
    try:
        p = still_path(job)
        if need_still(job): still(job, p)
        if job['kind'] == 'plate':
            if p.exists(): Image.open(p).convert('RGB').save(OUT / f"{job['id']}.webp", quality=86, method=6)
        else:
            sprite(job)
    except Exception as e:
        bad += 1; print('JOB FAIL', job['id'], str(e)[:300], flush=True)
print('done, failed:', bad)
