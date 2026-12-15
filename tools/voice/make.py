# Voice lines with Kokoro-82M (Apache 2.0) on CPU -> public/snd/<file>.mp3
import json, subprocess, sys, numpy as np, soundfile as sf
from kokoro import KPipeline
pipes = {}
for name, voice, text, speed in json.load(sys.stdin):
    lang = voice[0]
    pipes.setdefault(lang, KPipeline(lang_code=lang))
    audio = np.concatenate([np.asarray(a) for _, _, a in pipes[lang](text, voice=voice, speed=speed)])
    sf.write('/tmp/v.wav', audio, 24000)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', '/tmp/v.wav', '-af', 'loudnorm=I=-16',
                    '-ac', '1', '-b:a', '64k', f'public/snd/{name}.mp3'], check=True)
    print('ok', name, f'{len(audio) / 24000:.1f}s', flush=True)
