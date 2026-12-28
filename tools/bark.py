"""Cuts single barks of a real cocker spaniel out of one recording, for the dog of Skindeliškė.

The recording: https://freesound.org/people/rsn267/sounds/275590/ (CC0), saved as an mp3 and turned into data/raw/bark.wav (16 bit).
Writes public/assets/sound/bark.wav: ten barks, one every 0.4 s, mono, 24 kHz.
"""
import os, wave
import numpy as np

SLOT, RATE, BEFORE = .4, 24000, .012
STARTS = [.23, .98, 1.41, 1.87, 2.33, 3.73, 4.55, 5.45, 6.42, 11.14]  # seconds, where each one begins

w = wave.open('data/raw/bark.wav'); rate = w.getframerate()
v = np.frombuffer(w.readframes(w.getnframes()), np.int16).reshape(-1, w.getnchannels()).mean(1) / 32768
k = np.arange(-64, 65); low = np.sinc(k * RATE / rate * .94) * np.hamming(129); v = np.convolve(v, low / low.sum(), 'same')  # nothing above what 24 kHz can hold
loud = np.convolve(np.abs(v), np.ones(rate // 200) / (rate // 200), 'same'); out = []
for s in STARTS:
    a = int(s * rate) - int(.03 * rate); a += int(np.argmax(loud[a:a + int(.09 * rate)] > .02)) - int(BEFORE * rate)  # the very moment it begins
    t = np.arange(int(SLOT * RATE)) / RATE; q = np.interp(a / rate + t, np.arange(len(v)) / rate, v)
    after = np.flatnonzero(loud[a + int(.15 * rate):a + int(SLOT * rate)] < .012); end = min(.37, .15 + (after[0] / rate if len(after) else .22) + .04)
    q *= np.clip(t / .004, 0, 1) * np.clip((end - t) / .05, 0, 1); out.append(q / np.abs(q).max() * .92)
    print(f'{s:6.2f}  {end * 1000:.0f} ms')
os.makedirs('public/assets/sound', exist_ok=True)
with wave.open('public/assets/sound/bark.wav', 'wb') as f: f.setnchannels(1); f.setsampwidth(2); f.setframerate(RATE); f.writeframes((np.concatenate(out) * 32767).astype('<i2').tobytes())
