import re

CAL_CACHE = r"c:\Users\PC\VibeScript.Api\tools\calibration\round2_noise_c_gemini-3.1-flash-lite.cache.txt"
LOG_31 = r"C:\Users\PC\.gemini\antigravity\brain\00638665-aed7-4db9-b29f-fe644e95783d\.system_generated\tasks\task-14420.log"
LOG_35 = r"C:\Users\PC\.gemini\antigravity\brain\00638665-aed7-4db9-b29f-fe644e95783d\.system_generated\tasks\task-14421.log"

OOV_MAP = {
    "Golden Case Gốc": 0.0,
    "BREAKUP": 0.0,
    "ENGLISH": 45.4545,  # 45/99
    "UPBEAT": 0.0,
    "Hãy Trao Cho Anh (manual_subs)": 1.7974,  # 11/612
    "Nàng Thơ (manual_subs)": 0.0,
    "Yellow - Coldplay (manual_subs)": 22.7513,  # 43/189
    "Em Gái Mưa (auto_subs)": 4.2292,  # 31/733
    "Tháng Tư (Whisper)": 0.0,
    "Cô Đơn Trên Sofa (Whisper)": 0.2545,  # 1/393
}

def parse_pipe_rows(path, prefix):
    rows = []
    with open(path, encoding="utf-8-sig") as f:
        for line in f:
            line = line.strip()
            if not line.startswith(prefix):
                continue
            parts = dict(p.split("=", 1) for p in line.split("|")[1:])
            rows.append(parts)
    return rows

def pct_list(s):
    return [float(x.strip().rstrip("%")) for x in s.split("/")]

def gate_ratio(val, is_wl):
    return val > 15.0 if is_wl else val > 30.0

cal_rows = parse_pipe_rows(CAL_CACHE, "NOISEC|")
a2_31 = parse_pipe_rows(LOG_31, "A2|")
a2_35 = parse_pipe_rows(LOG_35, "A2|")

all_runs = []

for r in a2_31:
    inp = r["input"]
    is_wl = ("Whisper" in inp)
    is_en = inp in ("ENGLISH", "Yellow - Coldplay (manual_subs)")
    is_clean = inp in ("Golden Case Gốc", "BREAKUP", "ENGLISH", "UPBEAT", "Hãy Trao Cho Anh (manual_subs)", "Nàng Thơ (manual_subs)", "Yellow - Coldplay (manual_subs)")
    group = "clean" if is_clean else "real_broken"
    v11s = pct_list(r["v1.1"])
    lwrs = pct_list(r["lineWordRatio"])
    oov = OOV_MAP[inp]
    for k in range(3):
        all_runs.append({
            "model": r["model"], "group": group, "label": f"{inp} R{k+1}",
            "is_wl": is_wl, "is_en": is_en, "v11": v11s[k], "oov": oov, "lwr": lwrs[k]
        })

for r in a2_35:
    inp = r["input"]
    is_wl = ("Whisper" in inp)
    v11s = pct_list(r["v1.1"])
    lwrs = pct_list(r["lineWordRatio"])
    oov = OOV_MAP[inp]
    for k in range(3):
        all_runs.append({
            "model": r["model"], "group": "real_broken", "label": f"{inp} R{k+1}",
            "is_wl": is_wl, "is_en": False, "v11": v11s[k], "oov": oov, "lwr": lwrs[k]
        })

for r in cal_rows:
    inp = r["input"]
    is_wl = (r["type"] == "homophone_valid")
    tgt = int(r["target"].rstrip("%"))
    group = "noise_0" if tgt == 0 else f"noise_{r['type']}_{tgt}"
    v11s = pct_list(r["v1.1"])
    lwrs = pct_list(r["lineWordRatio"])
    if r["type"] == "oov_invalid":
        m = re.search(r"\((\d+)/(\d+)\)", r["actual"])
        oov = (int(m.group(1)) / int(m.group(2))) * 100.0 if m else float(r["oovDet"].rstrip("%"))
    else:
        oov = float(r["oovDet"].rstrip("%"))
    for k in range(3):
        all_runs.append({
            "model": r["model"], "group": group, "label": f"{inp}|{r['type']}|{tgt}% R{k+1}",
            "is_wl": is_wl, "is_en": False, "v11": v11s[k], "oov": oov, "lwr": lwrs[k]
        })

print(f"Total runs evaluated: {len(all_runs)}")

def eval_cand(run, mode, x_val=None, vi_only=False):
    a_blk = gate_ratio(run["v11"], run["is_wl"])
    if mode == "a":
        return a_blk
    eff_oov = 0.0 if (vi_only and run["is_en"]) else run["oov"]
    b_blk = gate_ratio(max(run["v11"], eff_oov), run["is_wl"])
    if mode == "b":
        return b_blk
    return b_blk or (run["lwr"] > x_val)

candidates = [
    ("a(v1.1)", "a", None, False),
    ("b(raw_oov)", "b", None, False),
    ("b(vi_guard)", "b", None, True),
    ("c35", "c", 35.0, True),
    ("c40", "c", 40.0, True),
    ("c45", "c", 45.0, True),
    ("c50", "c", 50.0, True),
]

def bucket_of(run):
    g = run["group"]
    if g == "clean": return "01_clean"
    if g == "real_broken": return "02_real_broken"
    if g == "noise_0": return "03_noise_0%"
    if "10" in g: return "04_noise_10%"
    if "20" in g: return "05_noise_20%"
    if "30" in g: return "06_noise_30%"
    if "50" in g: return "07_noise_50%"
    return g

for model_name in ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"]:
    sub = [r for r in all_runs if r["model"] == model_name]
    print(f"\n=== MODEL: {model_name} (n={len(sub)}) ===")
    buckets = sorted(set(bucket_of(r) for r in sub))
    for b in buckets:
        bruns = [r for r in sub if bucket_of(r) == b]
        stats = []
        for cname, cmode, cx, vg in candidates:
            blk = sum(1 for r in bruns if eval_cand(r, cmode, cx, vg))
            stats.append(f"{cname}={blk}/{len(bruns)}")
        print(f"  {b} (n={len(bruns)}): " + " | ".join(stats))

# Also summarize overall totals per model (broken noise split homophone vs oov >=30%)
print("\n=== OOV_INVALID 30% & 50% (n=24 runs: 12 at 30%, 12 at 50%) ===")
for tgt in (10, 20, 30, 50):
    sub = [r for r in all_runs if r["group"] == f"noise_oov_invalid_{tgt}"]
    stats = [f"{cname}={sum(1 for r in sub if eval_cand(r, cmode, cx, vg))}/{len(sub)}" for cname, cmode, cx, vg in candidates]
    print(f"  oov_invalid {tgt}%: " + " | ".join(stats))
for tgt in (10, 20, 30, 50):
    sub = [r for r in all_runs if r["group"] == f"noise_homophone_valid_{tgt}"]
    stats = [f"{cname}={sum(1 for r in sub if eval_cand(r, cmode, cx, vg))}/{len(sub)}" for cname, cmode, cx, vg in candidates]
    print(f"  homophone_valid {tgt}%: " + " | ".join(stats))
