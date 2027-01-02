CAL_CACHE = r"c:\Users\PC\VibeScript.Api\tools\calibration\round2_noise_c_gemini-3.1-flash-lite.cache.txt"
LOG_31 = r"C:\Users\PC\.gemini\antigravity\brain\00638665-aed7-4db9-b29f-fe644e95783d\.system_generated\tasks\task-14420.log"
LOG_35 = r"C:\Users\PC\.gemini\antigravity\brain\00638665-aed7-4db9-b29f-fe644e95783d\.system_generated\tasks\task-14421.log"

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

def is_blocked(val, is_wl):
    return val > 15.0 if is_wl else val > 30.0

cal_rows = parse_pipe_rows(CAL_CACHE, "NOISEC|")
a2_31 = parse_pipe_rows(LOG_31, "A2|")
a2_35 = parse_pipe_rows(LOG_35, "A2|")

print(f"Loaded: ABDE(3.1)={len(a2_31)}x3={len(a2_31)*3}, E2(3.5)={len(a2_35)}x3={len(a2_35)*3}, cal_c(3.1)={len(cal_rows)}x3={len(cal_rows)*3}, total={len(a2_31)*3+len(a2_35)*3+len(cal_rows)*3}")

def sim_a2(rows, label_type):
    total_cells = 0
    changed_i_r1 = 0
    changed_ii_r1 = 0
    changed_i_any = 0
    changed_ii_any = 0
    recheck_runs = 0
    per_row = []
    is_cal = (label_type == "cal_c")
    for r in rows:
        total_cells += 1
        inp = r["input"]
        model = r["model"]
        if is_cal:
            is_wl = (r["type"] == "homophone_valid")
            tag = f"{inp} | {r['type']} | {r['target']}"
        else:
            is_wl = ("Whisper" in inp)
            tag = inp
        v11 = pct_list(r["v1.1"])
        lo_b, hi_b = (10.0, 25.0) if is_wl else (20.0, 40.0)
        d_singles = [is_blocked(v, is_wl) for v in v11]
        d_max3 = is_blocked(max(v11), is_wl)
        d_rule2 = [d_max3 if (lo_b <= v <= hi_b) else is_blocked(v, is_wl) for v in v11]
        if d_max3 != d_singles[0]:
            changed_i_r1 += 1
        if d_rule2[0] != d_singles[0]:
            changed_ii_r1 += 1
        flips_i = sum(1 for k in range(3) if d_max3 != d_singles[k])
        flips_ii = sum(1 for k in range(3) if d_rule2[k] != d_singles[k])
        trig = sum(1 for v in v11 if lo_b <= v <= hi_b)
        changed_i_any += flips_i
        changed_ii_any += flips_ii
        recheck_runs += trig
        if flips_i > 0 or flips_ii > 0 or trig > 0:
            per_row.append((model, tag, is_wl, v11, d_singles, d_max3, flips_i, flips_ii, trig))
    print(f"\n=== A.2 ({label_type}, cells={total_cells}, single_runs={total_cells*3}) ===")
    print(f"  Rule (i) max3: flips vs R1 = {changed_i_r1}/{total_cells} ({changed_i_r1/total_cells:.1%}), flips across all single runs = {changed_i_any}/{total_cells*3} ({changed_i_any/(total_cells*3):.1%})")
    print(f"  Rule (ii) boundary [{recheck_runs}/{total_cells*3} runs in boundary]: flips vs R1 = {changed_ii_r1}/{total_cells} ({changed_ii_r1/total_cells:.1%}), flips across all single runs = {changed_ii_any}/{total_cells*3} ({changed_ii_any/(total_cells*3):.1%})")
    for row in per_row:
        m, tag, wl, v11, ds, dm, fi, fii, tr = row
        print(f"    {m} | {tag} | wl={wl} | v1.1={v11} | singles={['C' if x else 'Q' for x in ds]} | max3={'C' if dm else 'Q'} | flip(i)={fi}/3 | flip(ii)={fii}/3 | trig={tr}/3")

sim_a2(a2_31, "ABDE_10_inputs")
sim_a2(a2_35, "E2_2_inputs")
sim_a2(cal_rows, "cal_c")
