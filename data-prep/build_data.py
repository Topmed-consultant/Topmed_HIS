"""Phase 1: clean the TFAT workbook and emit JSON used by the app.
Usage: python build_data.py <TFAT.xlsx> <out_dir>"""
import csv, json, re, sys, warnings
from collections import Counter
import pandas as pd
warnings.filterwarnings("ignore")

src, out = sys.argv[1], sys.argv[2]
tf = pd.read_excel(src, sheet_name="Total functions").dropna(subset=["Module"])
report = []

PRIORITY = {"must-have": "Must-have", "should-have": "Should-have",
            "could-have": "Could-have", "nice-to-have": "Nice-to-have"}
THEME = {"functionality": "Functionality"}

def clean_text(s):
    s = str(s).replace("\r", "").strip()
    if len(s) > 1 and s[0] == '"' and s[-1] == '"':
        s = s[1:-1].strip()
    return re.sub(r"[ \t]+\n", "\n", s)

# scoring values + department weights straight from 'Evaluation values'
ev = pd.read_excel(src, sheet_name="Evaluation values", header=None)
answers = {"Not Available": 0, "Partial": 0.5, "Almost": 0.8, "Available": 1}
prio_w = {"Must-have": 5, "Should-have": 3, "Could-have": 2, "Nice-to-have": 1}
dept_w = {str(r[2]).strip(): int(r[3]) for r in ev.iloc[21:39].itertuples(index=False)}

rows, seen = [], set()
for r in tf.itertuples(index=False):
    fid = int(r[0])
    if fid in seen:
        report.append(f"duplicate id {fid} skipped"); continue
    seen.add(fid)
    p = PRIORITY.get(str(r.Priority).strip().lower())
    if p is None:
        report.append(f"function id {fid} ({r.Module_Guide}) has no priority in the source sheet -> defaultPriority=null (the interviewer sets it)")
    t = str(r.theme).strip(); t = THEME.get(t.lower(), t)
    rows.append({"id": fid, "department": str(r.Module_Guide).strip(),
                 "subModule": str(r.Module).strip(), "theme": t,
                 "grouping": "" if pd.isna(r.Grouping) else str(r.Grouping).strip(), "text": clean_text(r.Function),
                 "defaultPriority": p})

missing = {x["department"] for x in rows} - set(dept_w)
assert not missing, f"departments without weight: {missing}"
assert all(x["text"] for x in rows), "empty function text"

cnt = Counter(x["department"] for x in rows)
depts = [{"name": d, "weight": dept_w[d], "functionCount": cnt[d],
          "subModules": sorted({x["subModule"] for x in rows if x["department"] == d})}
         for d in sorted(dept_w, key=lambda k: (-dept_w[k], k))]

stray = tf[tf.iloc[:, 7].notna()] if tf.shape[1] > 7 else []
for r in (stray.itertuples(index=False) if len(stray) else []):
    report.append(f"stray note in extra column on function id {r[0]}: {r[7]!r}")

json.dump(rows, open(f"{out}/functions.json", "w"), ensure_ascii=False, indent=1)
json.dump({"departments": depts, "priorityWeights": prio_w,
           "answerScores": answers}, open(f"{out}/scoring.json", "w"), indent=1)
# CSVs for the Google Sheet tabs "Catalog" and "ScoringConfig" (the app loads them from the server after sign-in)
with open(f"{out}/catalog.csv", "w", newline="", encoding="utf-8") as fh:
    w = csv.writer(fh); w.writerow(["id", "department", "subModule", "theme", "grouping", "text", "defaultPriority"])
    for x in rows: w.writerow([x["id"], x["department"], x["subModule"], x["theme"], x["grouping"], x["text"], x["defaultPriority"] or ""])
with open(f"{out}/scoring.csv", "w", newline="", encoding="utf-8") as fh:
    w = csv.writer(fh); w.writerow(["type", "name", "value"])
    for k, v in prio_w.items(): w.writerow(["priority", k, v])
    for k, v in answers.items(): w.writerow(["answer", k, v])
    for d in depts: w.writerow(["department", d["name"], d["weight"]])
print("functions:", len(rows), "| departments:", len(depts))
print("priorities:", dict(Counter(str(x["defaultPriority"]) for x in rows)))
print("themes:", dict(Counter(x["theme"] for x in rows)))
print("answer scores:", answers, "| priority weights:", prio_w)
for d in depts: print(f"  {d['name']:34s} w={d['weight']} n={d['functionCount']}")
print("notes:", report or "none")
