"""Cuts the shouts of the two men in Kazlų Rūda out of recordings made for the game, with the speakers' consent.

  tools/.venv/bin/python tools/shouts.py deeper.m4a other.m4a          one recording for each man
  tools/.venv/bin/python tools/shouts.py both.m4a                      the first half is the one with the speaker, the second half the other
  … --only                                                             just lists what is in there

Each recording: "A?!", "Ko nori?", "Ko stovi?", "Mauk iš čia!", in this order, each the same number of times. Where that is not so, write the
seconds of the good ones into PICK. The recordings stay in data/raw. Writes public/assets/sound/shouts.wav: for each man each word twice, one every 1.25 s, mono, 24 kHz.
"""
import os, subprocess, sys, tempfile, wave
import numpy as np

WORDS, TAKES, SLOT, RATE, WORK = ['a', 'nori', 'stovi', 'mauk'], 2, 1.25, 24000, 48000
PICK = [{}, {}]  # for each man: {'nori': [12.3, 15.0]}, seconds in his recording

def read(path):
    with tempfile.TemporaryDirectory() as d:
        subprocess.run(['afconvert', '-f', 'WAVE', '-d', f'LEI16@{WORK}', '-c', '1', path, f'{d}/a.wav'], check=True)
        raw = open(f'{d}/a.wav', 'rb').read(); at = raw.index(b'data') + 8  # Python's own reader does not know the kind of wav it writes
        v = np.frombuffer(raw[at:at + int.from_bytes(raw[at - 4:at], 'little')], '<i2') / 32768
    q = np.fft.rfft(v); f = np.fft.rfftfreq(len(v), 1 / WORK)
    return np.fft.irfft(q * np.clip((f - 70) / 40, 0, 1) * np.clip((11800 - f) / 600, 0, 1), len(v))  # no rumble, and nothing above what 24 kHz can hold

def find(v):
    """[start, end] of every shout, seconds. Short silences, as before a k or a č, belong to it."""
    n = WORK // 100; loud = np.sqrt(np.convolve(v[:len(v) // n * n].reshape(-1, n).__pow__(2).mean(1), np.ones(3) / 3, 'same'))
    on = np.flatnonzero(loud > max(4 * np.percentile(loud, 15), .07 * np.percentile(loud, 99.5))); out = []
    for i in on:
        if out and i - out[-1][1] < 24: out[-1][1] = i
        else: out.append([i, i])
    return [(a / 100, (b + 1) / 100) for a, b in out if b - a >= 9]

def cut(v, a, b):
    t = np.arange(int(SLOT * RATE)) / RATE; end = min(b - a + .07, SLOT - .02); q = np.interp(a - .015 + t, np.arange(len(v)) / WORK, v, 0, 0)
    q *= np.clip(t / .006, 0, 1) * np.clip((end - t) / .06, 0, 1); body = np.sqrt(np.mean(q[:int(end * RATE)] ** 2))
    q = np.tanh(q / body * .27 * 1.15) / 1.15  # equally loud, the peaks rounded off
    return q / max(1, np.abs(q).max() / .95)

files = [f for f in sys.argv[1:] if f != '--only']; men = []
for f in files: v = read(f); men.append((v, find(v)))
if len(men) == 1: v, all_ = men[0]; h = len(all_) // 2; men = [(v, all_[:h]), (v, all_[h:])]
out = []
for k, (v, found) in enumerate(men):
    print('the one with the speaker' if k == 0 else 'the other'); each, odd = divmod(len(found), len(WORDS))
    for i, (a, b) in enumerate(found): print(f'  {a:6.2f} to {b:6.2f} s  {(b - a) * 1000:4.0f} ms  loudest {np.abs(v[int(a * WORK):int(b * WORK)]).max():.2f}  {WORDS[i // each] if each and not odd else "?"}')
    for i, w in enumerate(WORDS):
        if w in PICK[k]: mine = [min(found, key=lambda q: abs(q[0] - s)) for s in PICK[k][w]]
        elif odd or not each: sys.exit(f'  {len(found)} shouts are not the same number of each word: write the good ones into PICK') if '--only' not in sys.argv else None; continue
        else: mine = [q for q in found[i * each:(i + 1) * each] if np.abs(v[int(q[0] * WORK):int(q[1] * WORK)]).max() < .985] or found[i * each:(i + 1) * each]  # one that is too loud for the phone crackles
        out += [cut(v, *mine[j % len(mine)]) for j in range(TAKES)]
if '--only' not in sys.argv:
    os.makedirs('public/assets/sound', exist_ok=True)
    with wave.open('public/assets/sound/shouts.wav', 'wb') as f: f.setnchannels(1); f.setsampwidth(2); f.setframerate(RATE); f.writeframes((np.concatenate(out) * 32767).astype('<i2').tobytes())
    print(f'{len(out)} shouts, {os.path.getsize("public/assets/sound/shouts.wav") / 1000:.0f} kB')
