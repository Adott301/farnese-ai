import subprocess
import json
import os
import glob

out_dir = r"c:\Users\PC\VibeScript.Api\tools\calibration\a4_auto_subs"
os.makedirs(out_dir, exist_ok=True)
for bad in ["66dZVuDTm2I", "0LliU03F0O0", "71oyj3kxwYg"]:
    for f in glob.glob(os.path.join(out_dir, f"{bad}*")):
        os.remove(f)

single_queries = [
    ("Indie/Acoustic", "ytsearch5:Vu Buoc Qua Mua Co Don official"),
    ("Bolero", "ytsearch5:Nhu Quynh Duyen Phan official"),
    ("EDM/Pop", "ytsearch5:Hoang Thuy Linh See Tinh official"),
    ("Folk/Pop", "ytsearch5:Masew Tuy Am official"),
    ("Rap/Underground", "ytsearch5:Low G An Than official"),
]

kept = [os.path.basename(p).split(".")[0] for p in glob.glob(os.path.join(out_dir, "*.vtt"))]
print("Already kept:", kept, flush=True)

for genre, q in single_queries:
    if len(kept) >= 5:
        break
    p = subprocess.run(["yt-dlp", "--flat-playlist", "--dump-single-json", q], capture_output=True)
    if p.returncode != 0 or not p.stdout:
        continue
    d = json.loads(p.stdout.decode("utf-8", "replace"))
    for e in (d.get("entries") or [])[:4]:
        vid = e.get("id")
        if not vid or vid in kept:
            continue
        p2 = subprocess.run(["yt-dlp", "--dump-single-json", "--skip-download", f"https://www.youtube.com/watch?v={vid}"], capture_output=True)
        if p2.returncode != 0 or not p2.stdout:
            continue
        d2 = json.loads(p2.stdout.decode("utf-8", "replace"))
        dur = d2.get("duration") or 0
        if dur < 90 or dur > 480:
            continue
        subs = d2.get("subtitles") or {}
        autos = d2.get("automatic_captions") or {}
        has_manual_vi = any(k.startswith("vi") for k in subs.keys())
        auto_vi = [k for k in autos.keys() if k == "vi" or k.startswith("vi-")]
        if not has_manual_vi and auto_vi:
            out_tpl = os.path.join(out_dir, f"{vid}.%(ext)s")
            subprocess.run(
                ["yt-dlp", "--write-auto-sub", "--sub-lang", auto_vi[0], "--skip-download", "--convert-subs", "vtt", "-o", out_tpl, f"https://www.youtube.com/watch?v={vid}"],
                capture_output=True,
            )
            vtt_path = os.path.join(out_dir, f"{vid}.{auto_vi[0]}.vtt")
            if os.path.exists(vtt_path) and os.path.getsize(vtt_path) > 400:
                print(f"AUTO_SINGLE|{vid}|{genre}|{dur}s|{d2.get('title')}|bytes={os.path.getsize(vtt_path)}", flush=True)
                kept.append(vid)
                break
print("FINAL_AUTO_SUBS_COUNT=", len(kept), flush=True)
