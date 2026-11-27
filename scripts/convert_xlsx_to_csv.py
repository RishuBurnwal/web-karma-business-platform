"""Convert every sheet of an .xlsx workbook to a trimmed CSV file.

The in-browser parser rejects some workbooks (e.g. Rem30.xlsx), so this is the
reliable path: each sheet becomes <output>/<sheet>.csv, trimmed of the empty
trailing cells some scraped files carry (up to 16384 columns wide).

Usage:
  python scripts/convert_xlsx_to_csv.py Rem30.xlsx [output-directory]
"""

from __future__ import annotations

import csv
import re
import sys
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parents[1]


def trim_row(values: tuple) -> list:
    """Drop trailing empty cells so junk-width sheets shrink to real columns."""
    row = list(values)
    while row and (row[-1] is None or str(row[-1]).strip() == ""):
        row.pop()
    return row


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    source = Path(sys.argv[1]).resolve()
    output = ROOT / "Excel files" / "csv" if len(sys.argv) < 3 else Path(sys.argv[2])
    output.mkdir(parents=True, exist_ok=True)

    workbook = openpyxl.load_workbook(source, read_only=True, data_only=True)
    converted: list[str] = []
    for sheet_name in workbook.sheetnames:
        worksheet = workbook[sheet_name]
        rows = [trim_row(values) for values in worksheet.iter_rows(values_only=True)]
        rows = [row for row in rows if row]
        if not rows:
            continue
        # Width = widest trimmed row; keep every column up to that width.
        width = max(len(row) for row in rows)
        safe = re.sub(r"[^A-Za-z0-9 _-]+", "", sheet_name).strip().replace(" ", "_") or "sheet"
        target = output / f"{safe}.csv"
        with target.open("w", encoding="utf-8-sig", newline="") as handle:
            writer = csv.writer(handle)
            for row in rows:
                padded = [str(cell) if cell is not None else "" for cell in row]
                padded.extend([""] * (width - len(padded)))
                writer.writerow(padded[:width])
        converted.append(f"{target.name} ({len(rows) - 1} data rows)")
    workbook.close()
    print(f"Converted {len(converted)} sheet(s) from {source.name} into {output}:")
    for line in converted:
        print(f"  - {line}")


if __name__ == "__main__":
    main()