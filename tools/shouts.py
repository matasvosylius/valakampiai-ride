"""Cuts what the two guys near Kazlų Rūda shout out of four recordings, and puts all of it into one file.

The recordings: made with a computer voice of https://elevenlabs.io, data/raw/shouts/1.mp3 to 4.mp3. 3 and 4 are two takes of the same lines, 1 and 2 of a few more. Needs macOS (afconvert).
Writes public/assets/sound/shouts.m4a, and src/ride/lines.ts with where each line begins in it.
"""
import os, subprocess, wave
import numpy as np

RATE, BEFORE, AFTER = 44100, .06, .12
# What it is called, what he says, and seconds in the recording: of the one with the speaker (4 and 2), and of the other (3 and 1).
LINES = [
    ('timpom', 'Tu su timpom!', (4, .11, 1.08), (3, .09, 1.33)),
    ('privaz', 'Privažiuok biški!', (4, 1.27, 2.40), (3, 1.60, 3.21)),
    ('salma', 'Šalmą tai užsidėjai.', (4, 3.06, 4.37), (3, 4.27, 5.88)),
    ('dantis', 'O dantis kuo saugosi?', (4, 4.95, 6.39), (3, 7.03, 8.66)),
    ('girdi', 'Girdi?', (4, 6.62, 7.47), (3, 9.83, 10.87)),
    ('svilpiu', 'Aš tau švilpiu ar kam?', (4, 7.67, 8.95), (3, 11.16, 12.64)),
    ('trecias', 'Tu čia jau trečią ratą suki.', (4, 9.41, 11.13), (3, 13.74, 15.53)),
    ('ieskai', 'Ko ieškai?', (4, 11.79, 12.37), (3, 16.20, 17.05)),
    ('stabdziai', 'Ką, stabdžiai neveikia, kai su tavim šneka?', (4, 12.73, 14.51), (3, 18.06, 20.21)),
    ('greitas', 'O be dviračio irgi toks greitas?', (4, 14.96, 16.37), (3, 21.42, 23.60)),
    ('grazus', 'Nu gražus dviratis.', (4, 17.03, 18.05), (3, 24.82, 26.04)),
    ('mano', 'Mano irgi toks buvo.', (4, 18.97, 19.89), (3, 27.10, 28.38)),
    ('kol', 'Kol nepavogė.', (4, 20.18, 20.86), (3, 29.18, 30.00)),
    ('davai', 'Davai lenktynių!', (4, 21.23, 22.12), (3, 30.99, 32.20)),
    ('pescias', 'Tu pėsčias, aš su tavo dviračiu.', (4, 22.48, 24.16), (3, 33.56, 35.65)),
    ('sportas', 'Eee, sportas.', (4, 24.64, 25.42), (3, 36.44, 37.35)),
    ('rukyt', 'Turi parūkyt?', (4, 25.94, 26.56), (3, 38.55, 39.26)),
    ('rajonas', 'Tu čia ką, rajoną patruliuoji?', (4, 26.95, 28.36), (3, 40.50, 42.29)),
    ('duok', 'Duok biški ratą prasukt.', (4, 28.75, 30.04), (3, 43.49, 45.18)),
    ('gaili', 'Nu ko gaili?', (4, 30.74, 31.51), (3, 46.08, 47.03)),
    ('skubi', 'Kur taip skubi, sportininke?', (4, 32.04, 33.45), (3, 48.07, 49.80)),
    ('ziuri', 'Ko žiūri?', (4, 33.95, 34.72), (3, 50.99, 52.08)),
    ('nulipk', 'Nulipk, pašnekėsim.', (4, 35.18, 36.10), (3, 53.44, 54.81)),
    ('kiek', 'Klausyk, kiek dviratis kainuoja?', (4, 36.60, 38.01), (3, 56.16, 57.90)),
    ('atimsiu', 'O jeigu atimsiu?', (4, 38.51, 39.31), (3, 59.27, 60.47)),
    ('eiduok', 'Ei, duok ratą prasukt, ko gaili?', (2, .10, 2.79), (1, .24, 2.09)),
    ('eisport', 'Ei, sportininke, kur taip skubi?', (2, 2.88, 4.23), (1, 2.60, 4.23)),
    ('eikiek', 'Ei, kiek dviratis kainuoja?', (2, 6.47, 7.83), (1, 6.88, 8.29)),
]

def load(i):
    subprocess.run(['afconvert', '-f', 'WAVE', '-d', f'LEI16@{RATE}', '-c', '1', f'data/raw/shouts/{i}.mp3', f'data/raw/shouts/{i}.wav'], check=True)
    with wave.open(f'data/raw/shouts/{i}.wav') as w: return np.frombuffer(w.readframes(w.getnframes()), '<i2') / 32768

said, out, at, table = {i: load(i) for i in (1, 2, 3, 4)}, [], 0., []
for name, text, *takes in LINES:
    where = []
    for i, a, b in takes:
        x = said[i][max(0, round((a - .02) * RATE)):round((b + .04) * RATE)].copy(); t = np.arange(len(x)) / RATE
        x *= np.clip(t / .008, 0, 1) * np.clip((t[-1] - t) / .03, 0, 1)
        # What was said more quietly stays a little quieter, but has to be heard over the music.
        n = round(.05 * RATE); e = np.sort([np.sqrt(np.mean(x[k:k + n] ** 2)) for k in range(0, len(x) - n, n // 2)]); loud = 20 * np.log10(np.sqrt(np.mean(e[len(e) // 2:] ** 2)))
        x *= min(10 ** ((-9.5 - loud) * .75 / 20), .95 / np.abs(x).max()); x = np.tanh(x * 1.35) / np.tanh(1.35)
        where.append((round(at + BEFORE, 3), round(len(x) / RATE, 3))); x = np.concatenate([np.zeros(round(BEFORE * RATE)), x, np.zeros(round(AFTER * RATE))]); out.append(x); at += len(x) / RATE
    table.append(f"  {name}: {{ text: {text!r}, at: [[{where[0][0]}, {where[0][1]}], [{where[1][0]}, {where[1][1]}]] }},")

os.makedirs('public/assets/sound', exist_ok=True); tmp = 'data/raw/shouts/all.wav'
with wave.open(tmp, 'wb') as f: f.setnchannels(1); f.setsampwidth(2); f.setframerate(RATE); f.writeframes((np.concatenate(out) * 32000).astype('<i2').tobytes())
subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', '80000', '-q', '127', tmp, 'public/assets/sound/shouts.m4a'], check=True)
with open('src/ride/lines.ts', 'w') as f:
    f.write('/** What the two lads by the flats shout, and for each of them where it begins in shouts.m4a and how long it is, seconds. Written by tools/shouts.py. */\nexport const LINES = {\n' + '\n'.join(table) + '\n} as const satisfies Record<string, { text: string; at: readonly [readonly [number, number], readonly [number, number]] }>;\n')
print(f'{at:.1f} s, {os.path.getsize("public/assets/sound/shouts.m4a") / 1000:.0f} kB')
