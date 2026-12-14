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
    ids = [j['id'] for j in ALL if j['kind'] == 'sprite' and (SRC / f"{j['id']}.png").exists()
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
    H = job.get('cellh', 512)
    cells = [c.crop(c.getbbox()) for c in cells]
    cells = [c.resize((max(1, round(c.width * H / c.height)), H), Image.LANCZOS) for c in cells]
    W = max(c.width for c in cells)
    sheet = Image.new('RGBA', (W * len(cells), H))
    for i, c in enumerate(cells): sheet.paste(c, (i * W + (W - c.width) // 2, 0))
    sheet.save(OUT / f"{job['id']}.webp", quality=84, method=6)
    (OUT / f"{job['id']}.json").write_text(json.dumps({'frames': len(cells), 'w': W, 'h': H, 'fps': fps, 'still': is_still}))

def sprite(job):
    img = still_path(job)
    meta = OUT / f"{job['id']}.json"
    animated = meta.exists() and not json.loads(meta.read_text()).get('still')
    if animated: return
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
        cuts = [cut(Image.open(f)) for f in raw[1:]]  # frame 0 is the input still at another scale
        fh = cuts[0].height
        solid = lambda c: c.getchannel('A').point(lambda v: 255 if v > 160 else 0).getbbox()  # ignore faint shadow
        cells = [c for c in cuts if (b := solid(c)) and b[3] < fh - 2 and b[1] > 2]
        if len(cells) < 6: raise RuntimeError('figure left the frame')
        write_sheet(job, loop(cells), fps, False); print('clip ok', job['id'], flush=True); return
    except Exception as e:
        print('clip skipped', job['id'], str(e)[:160], flush=True)
    if not meta.exists(): write_sheet(job, [cut(Image.open(img))], 1, True); print('cut-out ok', job['id'])

def cpu_clip(job, path):
    # FastWan 2.2 TI2V 5B on this machine's CPU: 3 steps, 480x832, about 25 minutes
    cmd = [os.environ['SD'], '-M', 'vid_gen', '--diffusion-model', os.environ['SD_WAN'], '--type', 'q8_0',
           '--taesd', os.environ['SD_TAE'], '--t5xxl', os.environ['SD_UMT5'], '-i', str(still_path(job)),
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
    (OUT / f"{job['id']}.json").exists() and (OUT / f"{job['id']}.json").unlink()
    sprite(job); sys.exit()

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
