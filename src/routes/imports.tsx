import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import readXlsxFile, { readSheet } from "read-excel-file/browser";
import { SectionCard } from "@/components/shared/section-card";
import { ReferenceInput, useReferenceOptions } from "@/components/shared/reference-options";

import { importFields as fieldOptions, autoMap, prepareMatrix } from "@/lib/import-fields";

type Row = Record<string, unknown>;

function parseCsv(text: string): string[][] {
  // Strip a leading byte-order mark if present (common in exported CSVs).
  const source = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [[]];
  let value = "";
  let quoted = false;
  for (let index = 0; index < source.length; index++) {
    const char = source[index]!;
    if (char === '"' && source[index + 1] === '"' && quoted) {
      value += '"';
      index++;
    } else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) {
      rows.at(-1)!.push(value);
      value = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && source[index + 1] === "\n") index++;
      rows.at(-1)!.push(value);
      rows.push([]);
      value = "";
    } else value += char;
  }
  rows.at(-1)!.push(value);
  return rows.filter((row) => row.some((cell) => cell.trim()));
}

export const Route = createFileRoute("/imports")({ component: ImportPage });

function ImportPage() {
  const [matrix, setMatrix] = useState<unknown[][]>([]);
  const [headerRow, setHeaderRow] = useState(1);
  const [defaults, setDefaults] = useState({
    source: "",
    category: "",
    country: "",
    state: "",
    city: "",
  });
  const [firstRow, setFirstRow] = useState(1);
  const references = useReferenceOptions(defaults.country, defaults.state);
  const [rowCount, setRowCount] = useState(0);
  const [rollback, setRollback] = useState(true);
  const [fileName, setFileName] = useState("");
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [attributes, setAttributes] = useState<string[]>([]);
  const [result, setResult] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const loadMatrix = (name: string, input: unknown[][], headerIndex?: number) => {
    setMatrix(input);
    setFileName(name);
    setHeaders([]);
    setRows([]);
    const parsed = prepareMatrix(input, headerIndex);
    setHeaderRow(parsed.headerIndex + 1);
    setHeaders(parsed.headers);
    setRows(parsed.rows);
    setFirstRow(1);
    setRowCount(parsed.rows.length);
    const assigned = new Set<string>();
    setMapping(
      Object.fromEntries(
        parsed.headers.map((header) => {
          const field = autoMap(header);
          if (assigned.has(field)) return [header, ""];
          assigned.add(field);
          return [header, field];
        }),
      ),
    );
    setAttributes([]);
    setResult(
      `${parsed.rows.length} rows loaded locally. All ${parsed.headers.length} columns preserved. Map fields before any database write.`,
    );
  };

  const loadFile = async (file: File) => {
    setBusy(true);
    setHeaders([]);
    setRows([]);
    setResult("Reading workbook?");
    try {
      if (file.name.toLowerCase().endsWith(".csv")) {
        setSourceFile(null);
        setSheetNames([]);
        setSheetIndex(0);
        loadMatrix(file.name, parseCsv(await file.text()));
        return;
      }
      // List sheets first; each sheet's rows are then read on demand by name.
      // Some workbooks make the browser parser fail on sheet listing, so fall
      // back to reading the first sheet without a sheet option.
      let names: string[] = [];
      try {
        const workbook = (await readXlsxFile(file)) ?? [];
        names = workbook
          .map((sheet, index) => String(sheet?.sheet ?? `Sheet ${index + 1}`))
          .filter(Boolean);
      } catch {
        names = [];
      }
      setSourceFile(file);
      setSheetNames(names);
      const initial = Math.max(
        0,
        names.findIndex((name) => /^(all leads|leads)$/i.test(name)),
      );
      setSheetIndex(initial);
      const first = await readSheet(file, names[initial] ?? 1);
      loadMatrix(file.name, first);
    } catch (error) {
      setResult(
        error instanceof Error ? error.message : "Failed to read file. Upload CSV or .xlsx.",
      );
    } finally {
      setBusy(false);
    }
  };

  const selectSheet = async (index: number) => {
    if (!sourceFile || !sheetNames[index]) return;
    setSheetIndex(index);
    setBusy(true);
    setHeaders([]);
    setRows([]);
    try {
      const matrix = await readSheet(sourceFile, sheetNames[index]!);
      loadMatrix(fileName, matrix);
    } catch (error) {
      setResult(error instanceof Error ? error.message : "Failed to read the selected sheet.");
    } finally {
      setBusy(false);
    }
  };

  const selectedRows = rows.slice(Math.max(0, firstRow - 1), Math.max(0, firstRow - 1) + rowCount);

  const preview = async () => {
    setBusy(true);
    try {
      const response = await fetch("/api/imports/businesses/preview", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ headers, mapping, rows: selectedRows, defaults }),
      });
      const body = (await response.json()) as {
        validRows?: number;
        rejectedRows?: number;
        errors?: { row: number; error: string }[];
        error?: string;
      };
      setResult(
        response.ok
          ? `${body.validRows} valid rows; ${body.rejectedRows} need attention. Nothing has been written.${
              body.errors?.length
                ? " " +
                  body.errors
                    .slice(0, 5)
                    .map((item) => `Row ${item.row}: ${item.error}`)
                    .join("; ")
                : ""
            }`
          : (body.error ?? "Preview failed."),
      );
    } catch (error) {
      setResult(error instanceof Error ? error.message : "Request failed. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    setBusy(true);
    try {
      const response = await fetch("/api/imports/businesses/apply", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fileName,
          sheetName: sheetNames[sheetIndex],
          mapping,
          attributes,
          rows: selectedRows,
          defaults,
          rollback,
        }),
      });
      const body = (await response.json()) as {
        inserted?: number;
        updated?: number;
        matched?: number;
        rejected?: number;
        rejectedReasons?: string[];
        rolledBack?: boolean;
        errors?: { row: number; error: string }[];
        error?: string;
      };
      setResult(
        response.ok
          ? `${body.rolledBack ? "Verification rolled back (nothing saved)" : "Import complete"}: ${body.inserted} inserted, ${body.updated} updated, ${body.matched} matched (preserved), ${body.rejected} rejected.` +
              (body.rejectedReasons?.length
                ? ` Rejected: ${body.rejectedReasons.slice(0, 3).join(" ")}` +
                  (body.rejectedReasons.length > 3
                    ? ` (+${body.rejectedReasons.length - 3} more)`
                    : "")
                : "")
          : (body.error ?? "Import failed."),
      );
    } catch (error) {
      setResult(error instanceof Error ? error.message : "Request failed. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <SectionCard
        title="Import businesses"
        subtitle="Upload a CSV or Excel workbook, map its columns, preview validation, then apply one audited MySQL transaction."
      >
        <input
          aria-label="Import CSV or Excel file"
          type="file"
          className="block w-full rounded-lg border border-input bg-background p-2 text-sm file:mr-4 file:rounded-md file:border-0 file:bg-brand-blue file:px-4 file:py-2 file:font-medium file:text-white"
          accept=".csv,.xlsx"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void loadFile(file);
          }}
        />
        {sheetNames.length > 1 && (
          <label className="mt-4 block max-w-md text-sm font-medium">
            Sheet
            <select
              aria-label="Sheet"
              value={sheetIndex}
              onChange={(event) => void selectSheet(Number(event.target.value))}
              className="mt-1.5 w-full rounded-lg border border-input bg-background px-3 py-2"
            >
              {sheetNames.map((name, index) => (
                <option key={name + index} value={index}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        {matrix.length > 0 && (
          <label className="mt-4 flex items-center gap-3 text-sm">
            Header row
            <input
              type="number"
              aria-label="Header row"
              min={1}
              max={matrix.length}
              value={headerRow}
              className="w-24 rounded border bg-background p-2"
              onChange={(event) => {
                const value = Number(event.target.value);
                setHeaderRow(value);
                try {
                  loadMatrix(fileName, matrix, value - 1);
                } catch (error) {
                  setResult(String(error));
                }
              }}
            />
          </label>
        )}
        {headers.length > 0 && (
          <div className="mt-5 space-y-3">
            <p className="text-sm text-muted-foreground">
              Defaults fill empty cells only. Category, country, city and source must be mapped or
              supplied below. Unmapped columns remain in the original source record.
            </p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {Object.entries(defaults).map(([field, value]) => (
                <label key={field} className="grid gap-1 text-sm capitalize">
                  Default {field}
                  <ReferenceInput
                    options={references.options[field] ?? []}
                    aria-label={`Default ${field}`}
                    value={value}
                    className="rounded border bg-background p-2"
                    onChange={(event) =>
                      setDefaults((current) => ({ ...current, [field]: event.target.value }))
                    }
                  />
                </label>
              ))}
            </div>
            {references.error && (
              <p role="alert" className="text-sm text-destructive">
                {references.error}
              </p>
            )}
            {headers.map((header, position) => (
              <div key={header} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-center">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="min-w-0 flex-1 truncate font-mono text-sm" title={header}>
                    {header}
                  </span>
                  {([-1, 1] as const).map((direction) => (
                    <button
                      key={direction}
                      type="button"
                      aria-label={`Move ${header} ${direction < 0 ? "earlier" : "later"}`}
                      disabled={
                        busy || position + direction < 0 || position + direction >= headers.length
                      }
                      className="rounded border px-2 py-1 text-sm disabled:opacity-40"
                      onClick={() =>
                        setHeaders((current) => {
                          const next = [...current];
                          [next[position], next[position + direction]] = [
                            next[position + direction]!,
                            next[position]!,
                          ];
                          return next;
                        })
                      }
                    >
                      {direction < 0 ? "↑" : "↓"}
                    </button>
                  ))}
                </div>
                <select
                  aria-label={`Map ${header}`}
                  value={mapping[header] ?? ""}
                  onChange={(event) =>
                    setMapping((current) => ({ ...current, [header]: event.target.value }))
                  }
                  className="rounded-md border border-border bg-card p-2 text-sm"
                >
                  {fieldOptions.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={attributes.includes(header)}
                    onChange={(event) =>
                      setAttributes((current) =>
                        event.target.checked
                          ? [...current, header]
                          : current.filter((item) => item !== header),
                      )
                    }
                  />{" "}
                  Custom attribute
                </label>
              </div>
            ))}
            <div className="overflow-x-auto rounded border">
              <table className="min-w-max text-xs">
                <thead>
                  <tr>
                    {headers.map((header) => (
                      <th className="p-2 text-left" key={header}>
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 5).map((row, index) => (
                    <tr key={index}>
                      {headers.map((header) => (
                        <td
                          key={header}
                          className="max-w-64 truncate border-t p-2"
                          title={String(row[header])}
                        >
                          {String(row[header])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <label className="flex gap-2 text-sm">
              <input
                type="checkbox"
                checked={rollback}
                onChange={(event) => setRollback(event.target.checked)}
              />
              Verify with rollback (exercise MySQL writes without saving records)
            </label>
            <div className="flex flex-wrap gap-3 text-sm">
              <label className="grid gap-1">
                First data row
                <input
                  aria-label="First data row"
                  type="number"
                  min={1}
                  max={rows.length}
                  value={firstRow}
                  onChange={(event) => setFirstRow(Number(event.target.value))}
                  className="w-32 rounded border bg-background p-2"
                />
              </label>
              <label className="grid gap-1">
                Rows to import
                <input
                  aria-label="Rows to import"
                  type="number"
                  min={1}
                  max={rows.length}
                  value={rowCount}
                  onChange={(event) => setRowCount(Number(event.target.value))}
                  className="w-32 rounded border bg-background p-2"
                />
              </label>
              <span className="self-end pb-2">
                Selected {selectedRows.length} of {rows.length} rows
              </span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void preview()}
                className="rounded-md border border-border px-3 py-2 text-sm"
              >
                Preview validation
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void apply()}
                className="rounded-md bg-brand-blue px-3 py-2 text-sm text-white"
              >
                Apply to MySQL
              </button>
            </div>
          </div>
        )}
        {result && (
          <p role="status" className="mt-4 text-sm text-muted-foreground">
            {result}
          </p>
        )}
      </SectionCard>
    </div>
  );
}
