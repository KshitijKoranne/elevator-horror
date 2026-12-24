# Hindi voice lines with Indic Parler-TTS (AI4Bharat, Apache 2.0) on CPU -> public/snd/<file>.mp3
# Each sentence is said a few times; Whisper listens to every take and the clearest one is kept.
import json, os, re, subprocess, sys, unicodedata
import numpy as np, soundfile as sf, torch
from scipy.signal import fftconvolve, resample, butter, sosfilt
from faster_whisper import WhisperModel

ID = 'ai4bharat/indic-parler-tts'
try:  # the most natural free Hindi voice; its page asks each account to accept its terms once
    if os.environ.get('ENGINE') == 'kokoro': raise RuntimeError('same voice as the other lines')
    from parler_tts import ParlerTTSForConditionalGeneration
    from transformers import AutoTokenizer
    model = ParlerTTSForConditionalGeneration.from_pretrained(ID).eval()
    tok = AutoTokenizer.from_pretrained(ID)
    dtok = AutoTokenizer.from_pretrained(model.config.text_encoder._name_or_path)
    SR = model.config.sampling_rate
    print('voice: Indic Parler-TTS', flush=True)
except Exception as e:  # fall back to Kokoro's Hindi voices (Apache 2.0, no gate)
    print('voice: Kokoro Hindi, because', type(e).__name__, flush=True)
    from kokoro import KPipeline
    model, kpipe, SR = None, KPipeline(lang_code='h'), 24000
KOKORO = {'Aman': 'hm_omega', 'Rohit': 'hm_psi', 'Divya': 'hf_alpha', 'Rani': 'hf_beta'}
PACE = {'scream': 1.15, 'child': 1.1, 'near': 0.9, 'wrong': 0.72, 'tell': 0.88}
ear = WhisperModel('small', device='cpu', compute_type='int8')
rng = np.random.default_rng(7)

def norm(s): return re.sub(r'[^\w]', '', unicodedata.normalize('NFC', s))
def cer(a, b):
    a, b = norm(a), norm(b)
    d = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        p, d[0] = d[0], i
        for j, cb in enumerate(b, 1):
            p, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, p + (ca != cb))
    return d[len(b)] / max(1, len(b))

def make(speaker, style, text, kind, k):
    if not model:
        return np.concatenate([np.asarray(x) for _, _, x in kpipe(text, voice=KOKORO[speaker], speed=PACE[kind])]).astype(np.float32)
    torch.manual_seed(100 + k)
    d = dtok(f'{speaker} {style}', return_tensors='pt'); p = tok(text, return_tensors='pt')
    with torch.no_grad():
        a = model.generate(input_ids=d.input_ids, attention_mask=d.attention_mask,
                           prompt_input_ids=p.input_ids, prompt_attention_mask=p.attention_mask, do_sample=True, temperature=0.9)
    return a.cpu().numpy().squeeze().astype(np.float32)

def say(speaker, style, text, takes, kind):
    best = None
    for k in range(takes if model else 1):
        a = make(speaker, style, text, kind, k)
        sf.write('/tmp/take.wav', a, SR)
        heard = ''.join(s.text for s in ear.transcribe('/tmp/take.wav', language='hi', beam_size=5)[0])
        e = cer(heard, text) + 0.02 * max(0, len(a) / SR - 1.2 * len(text) / 8)  # a little against long mumbles
        print(f'   take {k}: {e:.2f} heard: {heard.strip()}', flush=True)
        if best is None or e < best[0]: best = (e, a, heard)
    return best

def trim(a):
    m = np.abs(a) > 0.02 * np.abs(a).max()
    i = np.argmax(m); j = len(a) - np.argmax(m[::-1])
    return a[max(0, i - int(0.05 * SR)): j + int(0.12 * SR)]

def room(sec, decay):
    t = np.arange(int(sec * SR)) / SR
    return (rng.standard_normal(len(t)) * np.exp(-t / decay)).astype(np.float32)

def pitch(a, r): return resample(a, int(len(a) / r)).astype(np.float32)  # higher and faster, or lower and slower

def fx(a, kind):
    hp = butter(2, 120, 'hp', fs=SR, output='sos')
    a = sosfilt(hp, a)
    if kind == 'child': a = pitch(a, 1.22)
    if kind == 'tell': a = pitch(a, 0.94)
    if kind == 'wrong':
        a = pitch(a, 0.8)
        env = np.convolve(np.abs(a), np.ones(400) / 400, 'same')
        air = sosfilt(butter(2, 2500, 'hp', fs=SR, output='sos'), rng.standard_normal(len(a))) * env * 0.6
        a = a + air  # a breath under the words
        pre = fftconvolve(a[::-1], room(1.4, 0.45))[::-1]  # the echo comes before the words
        a = np.concatenate([np.zeros(len(pre) - len(a), np.float32), a]) + pre / np.abs(pre).max() * np.abs(a).max() * 0.5
    wet = {'scream': (0.6, 0.25), 'child': (0.6, 0.25), 'near': (0.3, 0.12), 'tell': (1.2, 0.35), 'wrong': (1.6, 0.5)}[kind]
    r = fftconvolve(a, room(*wet))[:len(a) + int(wet[0] * SR)]
    a = np.concatenate([a, np.zeros(len(r) - len(a))])
    out = a + r / np.abs(r).max() * np.abs(a).max() * (0.35 if kind in ('tell', 'wrong') else 0.18)
    return (out / np.abs(out).max() * 0.9).astype(np.float32)

for name, speaker, style, text, kind in json.load(sys.stdin):
    parts = [s for s in re.split(r'(?<=[।!?])\s+', text) if s.strip()] if kind == 'tell' else [text]
    takes = 2 if kind == 'tell' else 3
    print(name, flush=True)
    clips, worst = [], 0
    for s in parts:
        e, a, heard = say(speaker, style, s, takes, kind)
        worst = max(worst, e)
        clips += [trim(a), np.zeros(int(0.45 * SR), np.float32)]
    a = fx(np.concatenate(clips[:-1]), kind)
    sf.write('/tmp/v.wav', a, SR)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', '/tmp/v.wav', '-af', 'loudnorm=I=-16:TP=-1.5',
                    '-ac', '1', '-ar', '44100', '-b:a', '80k', f'public/snd/{name}.mp3'], check=True)
    print(f'ok {name} {len(a) / SR:.1f}s worst-take-error {worst:.2f}', flush=True)
