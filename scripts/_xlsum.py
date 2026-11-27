import pandas as pd
out = []
for path in ["Austin.xlsx", "Rem30.xlsx"]:
    xl = pd.ExcelFile(path)
    out.append(f"=== {path} === sheets: {len(xl.sheet_names)}")
    for name in xl.sheet_names:
        try:
            n = len(pd.read_excel(path, sheet_name=name, usecols=[0]))
            cols = len(pd.read_excel(path, sheet_name=name, nrows=1).columns)
            out.append(f"  {name!r}: rows={n} cols={cols}")
        except Exception as e:
            out.append(f"  {name!r}: ERR {e}")
open("scripts/_xlsummary.txt", "w", encoding="utf-8").write("\n".join(out))
print("done", len(out), "lines")
