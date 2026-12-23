"""Fetch the field recordings listed in sounds.json into $RAW_DIR/sound, one at a time (about 270 MB).

They come from the Internet Archive and Wikimedia Commons. Commons answers a quick series of large files with "429, come back
in ten minutes", so there is a pause after each one and every Retry-After is obeyed. Files that are already there are kept.
"""
import hashlib, json, time, urllib.error, urllib.request
from pathlib import Path
from geo import RAW

UA = {"User-Agent": "world-builder/1.0"}


def right(b, s):
    k = "sha1" if "sha1" in s else "md5"; return hashlib.new(k, b).hexdigest() == s[k]


def get(s):
    d = RAW / "sound" / s["key"]; f = d / ("src" + Path(urllib.request.url2pathname(s["url"])).suffix.lower())
    if f.exists() and right(f.read_bytes(), s): return False
    d.mkdir(parents=True, exist_ok=True)
    for k in range(6):
        try: b = urllib.request.urlopen(urllib.request.Request(s["url"], headers=UA), timeout=300).read(); break
        except urllib.error.HTTPError as e:
            if e.code not in (429, 503) or k == 5: raise
            t = int(e.headers.get("Retry-After") or 60 * 2 ** k); print(f"  asked to wait {t} s", flush=True); time.sleep(t + 1)
    if not right(b, s): raise SystemExit(f"{s['key']}: not the file it used to be, see {s['page']}")
    f.write_bytes(b); print(f"{s['key']:12} {len(b) / 1e6:5.1f} MB  {s['by']}, {s['licence']}", flush=True); return True


for s in json.loads((Path(__file__).parent / "sounds.json").read_text())["sources"]:
    if get(s): time.sleep(45 if "wikimedia" in s["url"] else 3)
