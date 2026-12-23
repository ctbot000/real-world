"""Cut, clean and level the field recordings of sounds.json: public/data/sound/*.mp3 and public/data/sound.json.

A loop is stored a little longer than one round, so any window of one round repeats without a seam, however many samples
a decoder drops at the start. Single sounds lie side by side in one file with silence between them; sound.json says where.
Every sound is brought to the same loudness (-20 LUFS: the whole loop, or the loudest 0.4 s of a single sound); `g` undoes
what the headroom for its peaks cost. How loud a thing really is, is decided in src/sim/ears.ts.
Usage: RAW_DIR=/path/to/raw python tools/bake_sounds.py [name ...]
"""
import concurrent.futures as cf, json, os, shutil, subprocess, sys
import numpy as np
from scipy.signal import butter, lfilter, sosfiltfilt, stft, istft
from scipy.ndimage import uniform_filter, gaussian_filter1d, maximum_filter1d
from geo import RAW, OUT

SR, PAD, GAP = 44100, .12, .14
FF = shutil.which("ffmpeg") or "/opt/homebrew/bin/ffmpeg"
DIR = OUT / "sound"


def load(key):
    f = sorted((RAW / "sound" / key).glob("src.*"))[0]
    b = subprocess.run([FF, "-v", "error", "-i", str(f), "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"], capture_output=True, check=True).stdout
    return np.frombuffer(b, np.float32).reshape(-1, 2).astype(np.float64)


def band(x, lo=None, hi=None, order=4):
    if lo: x = sosfiltfilt(butter(order, lo, "high", fs=SR, output="sos"), x, axis=0)
    if hi: x = sosfiltfilt(butter(order, hi, "low", fs=SR, output="sos"), x, axis=0)
    return x


def weigh(x):
    """K-weighting of ITU-R BS.1770: how loud an ear finds each frequency."""
    def shelf(f0, G, Q):
        K = np.tan(np.pi * f0 / SR); Vh = 10 ** (G / 20); Vb = Vh ** .4996667741545416; a0 = 1 + K / Q + K * K
        return [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0], [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0]
    def high(f0, Q):
        K = np.tan(np.pi * f0 / SR); a0 = 1 + K / Q + K * K
        return [1, -2, 1], [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0]
    for b, a in (shelf(1681.974450955533, 3.999843853973347, .7071752369554196), high(38.13547087602444, .5003270373238773)): x = lfilter(b, a, x, axis=0)
    return x


def loudness(x, window=None):
    """LUFS of the whole, or of the loudest window of that many seconds. One channel counts as two, as it is heard on both sides."""
    p = (weigh(x) ** 2).sum(1) * (2 if x.shape[1] == 1 else 1)
    if window:
        n = int(window * SR); p = np.pad(p, (0, max(0, n - len(p)))); c = np.cumsum(np.concatenate([[0], p])); m = (c[n:] - c[:-n]).max() / n
    else: m = p.mean()
    return -.691 + 10 * np.log10(m + 1e-12)


def clean(x, depth=20, over=2.2, q=12):
    """Lowers a steady background: its spectrum is what every band falls back to between the sounds."""
    n, h = 2048, 512; f, t, Z = stft(x.T, SR, nperseg=n, noverlap=n - h); P = uniform_filter((np.abs(Z) ** 2).mean(0), (3, 3))
    N = np.percentile(P, q, axis=1, keepdims=True) * 1.6; g = np.clip(1 - over * N / (P + 1e-20), 10 ** (-depth / 20), 1); g = uniform_filter(g, (5, 3))
    return istft(Z * g, SR, nperseg=n, noverlap=n - h)[1].T[:len(x)]


def steady(x, win, k):
    """Evens out slow swells, so that a loop does not give itself away."""
    n = SR // 100; e = (x[:len(x) // n * n] ** 2).sum(1).reshape(-1, n).mean(1); e = np.sqrt(gaussian_filter1d(e, win * 40, mode="nearest") + 1e-12)
    e = np.interp(np.arange(len(x)), (np.arange(len(e)) + .5) * n, e)[:, None]; return x * (e.mean() / e) ** k


def soft(x, over):
    """Holds back what sticks out by more than `over` dB, such as a drop that falls right at the microphone."""
    n = SR // 500; m = maximum_filter1d(np.abs(x[:len(x) // n * n]).max(1).reshape(-1, n).max(1), 5); g = np.minimum(1, (np.sqrt((x ** 2).mean()) * 10 ** (over / 20) / (m + 1e-9)) ** .85)
    return x * np.interp(np.arange(len(x)), (np.arange(len(g)) + .5) * n, gaussian_filter1d(g, 1.5, mode="nearest"))[:, None]


def loop(x, fade):
    n = len(x) - int(fade * SR); w = np.linspace(0, 1, len(x) - n)[:, None]; y = x[:n].copy(); y[:len(w)] = y[:len(w)] * np.sin(w * np.pi / 2) + x[n:] * np.cos(w * np.pi / 2); return y


def ramp(x, a, b):
    y = x.copy(); n, m = int(a * SR), int(b * SR); y[:n] *= np.linspace(0, 1, n)[:, None]; y[-m:] *= (np.linspace(1, 0, m) ** 2)[:, None]; return y


def write(name, x, rate, sr):
    p = subprocess.run([FF, "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", str(x.shape[1]), "-i", "-", "-map_metadata", "-1", "-ar", str(sr), "-c:a", "libmp3lame", "-b:a", f"{rate}k", "-compression_level", "0", str(DIR / f"{name}.mp3")], input=x.astype(np.float32).tobytes(), capture_output=True)
    if p.returncode: raise RuntimeError(p.stderr.decode())


def bake(name):
    C = CUTS[name]; o = C.get("o", {}); raw = {}
    def piece(src, t0, t1):
        if src not in raw:
            x = load(src); x = x.mean(1, keepdims=True) if o.get("ch", 1) == 1 else x; raw[src] = x
        x = raw[src]; m = int(.5 * SR); a, b = int(t0 * SR), int(t1 * SR); lo = max(0, a - m); y = band(x[lo:min(len(x), b + m)], o.get("lo"), o.get("hi")); return y[a - lo:a - lo + b - a]
    if C["k"] == "loop":
        x = piece(*C["at"])
        if "clean" in o: x = clean(x, **o["clean"])
        if "steady" in o: x = steady(x, *o["steady"])
        if "soft" in o: x = soft(x, o["soft"])
        x = loop(x, o.get("fade", 1.5)); L = len(x) / SR; x *= 10 ** ((-20 - loudness(x)) / 20); p = int(PAD * SR); y = np.concatenate([x[-p:], x, x[:p]]); info = dict(n=round(L, 5))
    else:
        out, at, T = [], [], 0.; quiet = np.zeros((int(GAP * SR), 1)); src = {}
        for cut in C["at"]:
            s, t0, t1 = cut[:3]
            if "clean" in o:
                if s not in src: a0 = min(c[1] for c in C["at"] if c[0] == s); a1 = max(c[2] for c in C["at"] if c[0] == s); lo = max(0, a0 - 3); src[s] = (lo, clean(piece(s, lo, min(a1 + 3, len(load(s)) / SR - .6)), **o["clean"]))
                lo, w = src[s]; y = w[int((t0 - lo) * SR):int((t1 - lo) * SR)]
            else: y = piece(s, t0, t1)
            y = ramp(y, *o.get("ramp", (.008, .06))); y = y * 10 ** ((-20 - loudness(y, o.get("win", .4))) / 20)
            if "speed" in o: n = int(len(y) / o["speed"]); y = np.interp(np.arange(n) * o["speed"], np.arange(len(y)), y[:, 0])[:, None]
            out += [quiet, y]; at.append([round(T + GAP, 4), round(len(y) / SR, 4)]); T += GAP + len(y) / SR
        y = np.concatenate(out + [quiet]); info = dict(t=at)
    top = np.abs(y).max(); k = min(1, .84 / top); write(name, y * k, o.get("rate", 128 if y.shape[1] == 2 else 72), o.get("sr", SR)); info["g"] = round(1 / k, 3); return name, info, (DIR / f"{name}.mp3").stat().st_size


CUTS = json.loads((__import__("pathlib").Path(__file__).parent / "sounds.json").read_text())["cuts"]
if __name__ == "__main__":
    names = sys.argv[1:] or list(CUTS); DIR.mkdir(parents=True, exist_ok=True); F = OUT / "sound.json"; J = json.loads(F.read_text()) if F.exists() and sys.argv[1:] else {}
    with cf.ProcessPoolExecutor(min(6, os.cpu_count() or 2)) as ex:
        size = 0
        for n, info, b in ex.map(bake, names): J[n] = info; size += b; print(f"{n:12} {b / 1024:6.0f} KB  g {info['g']:<6} {info.get('n') or len(info['t'])}", flush=True)
    F.write_text(json.dumps({k: J[k] for k in CUTS if k in J}, separators=(",", ":"))); print("total", size // 1024, "KB")
