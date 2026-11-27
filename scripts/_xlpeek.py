import pandas as pd, sys
for path in ["Austin.xlsx", "Rem30.xlsx"]:
    xl = pd.ExcelFile(path)
    print(f"\n=== {path} === sheets: {len(xl.sheet_names)}")
    for name in xl.sheet_names:
        df = pd.read_excel(path, sheet_name=name, nrows=3)
        print(f"  sheet={name!r} cols={list(df.columns)}")
        print(f"     total_rows=", end="")
        try:
            full = pd.read_excel(path, sheet_name=name, usecols=[0])
            print(len(full))
        except Exception as e:
            print("ERR", e)
