#!/usr/bin/env python3
"""Builds music/*.mp3 from the masters in music/source/ (needs numpy and ffmpeg).
Each song plays its intro once, then repeats a whole number of bars. The last beat of the loop blends into the beat that
leads into the loop start, so the jump back is continuous. A second of the loop start is copied past the loop end, and the
game's loop points sit half a second in, so an MP3 decoder's start delay can't open a gap. Paste the printed MUSIC line into the game."""
import os, re, subprocess, numpy as np
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'music')
SR, LUFS = 48000, -18.0
# name: master, seconds trimmed off the front, loop start and end in the master (on the beat), beat length
SONGS = {'menu': ('cuud-theme', 'Cuud Theme.m4a', 0.0, 12.958, 36, 60 / 145),
         'a': ('game-theme', 'Game Theme.mp3', 0.45, 3.030, 22, 0.5),
         'b': ('cuud-intense', 'Cuud Intense Theme.mp3', 0.0, 19.524, 20, 0.5)}

def decode(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)

def loudness(x):
    p = subprocess.run(['ffmpeg', '-hide_banner', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-af', 'ebur128', '-f', 'null', '-'], input=x.astype(np.float32).tobytes(), capture_output=True, check=True)
    return float(re.findall(r'I:\s+(-?[\d.]+) LUFS', p.stderr.decode())[-1])

line = []
for key, (out, master, trim, start, bars, beat) in SONGS.items():
    y = decode(os.path.join(root, 'source', master))
    s = int(round(start * SR)); n = int(round(bars * 4 * beat * SR)); X = int(round(beat * SR))
    # nudge the loop length by a few milliseconds so the drum hits on both sides of the seam line up
    ref = y[s - X:s].mean(1)
    def match(d):
        c = y[s + n + d - X:s + n + d].mean(1)
        return float(np.dot(ref, c) / (np.linalg.norm(ref) * np.linalg.norm(c) + 1e-9))
    d = max(range(-480, 481), key=match); r = match(d); n += d; e = s + n
    t = np.linspace(0, 1, X)[:, None]
    # equal-gain for matching material, equal-power for different material, so the level holds through the blend
    k = 1 / np.sqrt(t ** 2 + (1 - t) ** 2 + 2 * max(r, 0) * t * (1 - t))
    body = y[:e].copy(); body[e - X:e] = (y[e - X:e] * (1 - t) + y[s - X:s] * t) * k
    full = np.concatenate([body, body[s:s + SR]])[int(trim * SR):]
    g = 10 ** ((LUFS - loudness(full)) / 20); full *= g
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-q:a', '3', os.path.join(root, out + '.mp3')], input=full.astype(np.float32).tobytes(), check=True)
    a = s / SR - trim + .5; b = a + n / SR
    print(f'# {out}: {bars} bars, match {r:.2f}, nudge {d / 48:.1f} ms, peak {np.abs(full).max():.2f}, {loudness(full):.1f} LUFS')
    line.append(f"{key}:{{f:'music/{out}.mp3',a:{a:.5f},b:{b:.5f}}}")
print('const MUSIC={' + ','.join(line) + '},')
