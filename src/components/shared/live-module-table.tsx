import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Download, Search } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { SectionCard } from "./section-card";
import { isDropdownColumn, moduleDateColumns } from "@/lib/module-filters";
import { countryFilterOptions } from "@/lib/world-countries";
import { useAppState } from "@/lib/app-state";

type Result = {
  title: string;
  columns: string[];
  rows: Record<string, unknown>[];
  total: number;
  page?: number;
  pageSize?: number;
  labels?: Record<string, string> | null;
  filterOptions?: Record<string, string[]>;
};

const SERIAL_COLUMN = "srNo";
const isSerialColumn = (column: string) => column === SERIAL_COLUMN;
const display = (value: unknown) => {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value);
  if (value === true) return "Yes";
  if (value === false) return "No";
  return String(value);
};
const plain = (value: unknown) => {
  if (value === null || value === undefined || value === "") return "";
  return String(value);
};
const websiteHref = (value: unknown) => {
  const text = plain(value).trim();
  if (!text) return "";
  const candidate = /^https?:\/\//i.test(text) ? text : `https://${text.replace(/^\/+/, "")}`;
  try {
    const url = new URL(candidate);
    if ((url.protocol !== "http:" && url.protocol !== "https:") || !url.hostname) return "";
    return url.href;
  } catch {
    return "";
  }
};
const EDIT_FIELDS = [
  "businessName",
  "category",
  "website",
  "phone",
  "email",
  "googleRating",
  "yelpRating",
  "country",
  "state",
  "city",
  "address",
  "status",
  "createdAt",
  "updatedAt",
  "highlight",
] as const;
const FIELD_LABELS: Record<string, string> = {
  businessName: "Business Name",
  category: "Category",
  website: "Website",
  phone: "Phone",
  email: "Email",
  googleRating: "Google",
  yelpRating: "Yelp",
  country: "Country",
  state: "State",
  city: "City",
  address: "Address",
  status: "Status",
  createdAt: "Created at",
  updatedAt: "Updated at",
};
type Place = { country: string; state: string; city: string };
type RowDraft = { values: Record<string, string>; original: Record<string, string> };
const snapshotRow = (row: Record<string, unknown>) =>
  Object.fromEntries(
    EDIT_FIELDS.map((field) => [
      field,
      field === "highlight" ? plain(row["highlight"]) : plain(row[field]),
    ]),
  );
const toDateTimeLocal = (value: string) => (value ? value.replace(" ", "T").slice(0, 19) : "");
const fromDateTimeLocal = (value: string) =>
  value ? `${value.replace("T", " ").slice(0, 19)}${value.length === 16 ? ":00" : ""}` : "";

type LiveModuleTableProps = {
  module: string;
  description: string;
  toolbar?: ReactNode;
  refreshKey?: number;
  rowActions?: (row: Record<string, unknown>, refresh: () => void) => ReactNode;
};

export function LiveModuleTable({
  module,
  description,
  toolbar,
  refreshKey = 0,
  rowActions,
}: LiveModuleTableProps) {
  const [exportError, setExportError] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timeout);
  }, [search]);
  const { range, setRangeDays } = useAppState();
  const date = (value: Date) =>
    `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  const from = moduleDateColumns[module] && range.days ? date(range.from) : "";
  const to = from ? date(range.to) : "";
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [sort, setSort] = useState(module === "businesses" ? "businessName" : "");
  const [dir, setDir] = useState<"asc" | "desc">("asc");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const editableGrid = module === "businesses";
  const [editMode, setEditMode] = useState(false);
  const [editingRows, setEditingRows] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [commentEdit, setCommentEdit] = useState<{ id: string; value: string } | null>(null);
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshAsk, setRefreshAsk] = useState(false);
  const [discardAsk, setDiscardAsk] = useState(false);
  const [places, setPlaces] = useState<Place[]>([]);
  const [categoryNames, setCategoryNames] = useState<string[]>([]);
  const [choicesLoaded, setChoicesLoaded] = useState(false);
  const setFilter = (column: string, value: string) => {
    setFilters((current) => {
      const next = { ...current, [column]: value };
      if (column.toLowerCase() === "country") {
        delete next["state"];
        delete next["stateAbbr"];
        delete next["city"];
      } else if (/^(state|stateabbr)$/i.test(column)) delete next["city"];
      return next;
    });
    setPage(0);
  };
  const query = useQuery({
    queryKey: [
      "module",
      module,
      page,
      pageSize,
      debouncedSearch,
      sort,
      dir,
      filters,
      refreshKey,
      from,
      to,
    ],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        q: debouncedSearch,
        from,
        to,
        sort,
        dir,
        filters: JSON.stringify(filters),
      });
      const response = await fetch(`/api/modules/${module}?${params}`);
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error ?? "Unable to load live MySQL data.");
      }
      return response.json() as Promise<Result>;
    },
    // Keep the previous page (and its inputs) mounted while new data loads so
    // keyboard focus in the search box and column filters is never lost.
    placeholderData: (previous) => previous,
  });
  const shown = useMemo(() => query.data?.rows ?? [], [query.data]);
  const toggleSort = (column: string) => {
    setPage(0);
    if (sort === column) setDir((current) => (current === "asc" ? "desc" : "asc"));
    else {
      setSort(column);
      setDir("asc");
    }
  };
  const exportCsv = async () => {
    const params = new URLSearchParams({
      q: search,
      from,
      to,
      sort,
      dir,
      filters: JSON.stringify(filters),
      export: "1",
    });
    setExportError("");
    const response = await fetch(`/api/modules/${module}?${params}`);
    if (!response.ok) {
      setExportError("Export failed. Check the database connection and try again.");
      return;
    }
    const payload = (await response.json()) as Result;
    if (!payload) return;
    const quote = (value: unknown) => {
      const text = display(value);
      const spreadsheetSafe = /^[=+\-@]/.test(text) ? `'${text}` : text;
      return `"${spreadsheetSafe.replaceAll('"', '""')}"`;
    };
    const csv = [
      payload.columns.map((column) => quote(payload.labels?.[column] ?? column)).join(","),
      ...payload.rows.map((row) => payload.columns.map((column) => quote(row[column])).join(",")),
    ].join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    link.download = `${module}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };
  const dirtyIds = Object.entries(drafts).flatMap(([id, draft]) =>
    EDIT_FIELDS.some((field) => draft.values[field] !== draft.original[field]) ? [id] : [],
  );
  const dirty = dirtyIds.length > 0;
  useEffect(() => {
    if (!editableGrid || !dirty) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "F5" || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "r")) {
        event.preventDefault();
        setRefreshAsk(true);
      }
    };
    const onUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [dirty, editableGrid]);
  useEffect(() => {
    if (!editMode || !editableGrid || choicesLoaded) return;
    void fetch("/api/lookups/form-options")
      .then((response) => response.json())
      .then((body: { categories?: string[]; locations?: Place[] }) => {
        setCategoryNames(body.categories ?? []);
        setPlaces(body.locations ?? []);
      })
      .catch(() => setSaveError("Could not load dropdown choices."))
      .finally(() => setChoicesLoaded(true));
  }, [editMode, editableGrid, choicesLoaded]);
  const leaveEditMode = () => {
    setEditMode(false);
    setEditingRows([]);
    setDrafts({});
    setSaveError("");
    setDiscardAsk(false);
  };
  const changeDraft = (row: Record<string, unknown>, patch: Record<string, string>) => {
    const id = String(row["id"]);
    setDrafts((current) => {
      const existing = current[id];
      const original = existing?.original ?? snapshotRow(row);
      return {
        ...current,
        [id]: { original, values: { ...(existing?.values ?? original), ...patch } },
      };
    });
    setEditingRows((current) => (current.includes(id) ? current : [...current, id]));
  };
  const fieldValue = (row: Record<string, unknown>, field: string) => {
    const draft = drafts[String(row["id"])];
    if (draft && Object.prototype.hasOwnProperty.call(draft.values, field)) return draft.values[field] ?? "";
    return field === "highlight" ? plain(row["highlight"]) : plain(row[field]);
  };
  const saveEdits = async () => {
    const rows = dirtyIds.map((id) => {
      const draft = drafts[id]!;
      return { id: Number(id), ...draft.values };
    });
    setSaving(true);
    setSaveError("");
    try {
      const response = await fetch("/api/businesses/grid", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ rows }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Could not save edits.");
      setDrafts({});
      setEditingRows([]);
      await query.refetch();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not save edits.");
    } finally {
      setSaving(false);
    }
  };
  const saveComment = async (id: string, value: string) => {
    setCommentEdit(null);
    const response = await fetch(`/api/businesses/${id}/comment`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ comment: value }),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) {
      setSaveError(body.error ?? "Could not save the comment.");
      return;
    }
    await query.refetch();
  };
  const paintRows = (color: string) => {
    if (!editingRows.length) return;
    setDrafts((current) => {
      const next = { ...current };
      for (const id of editingRows) {
        const row = shown.find((item) => String(item["id"]) === id);
        const existing = next[id];
        const original = existing?.original ?? (row ? snapshotRow(row) : {});
        const values = { ...(existing?.values ?? original) };
        values["highlight"] = color;
        next[id] = { original, values };
      }
      return next;
    });
  };
  if (query.isPending)
    return <p className="text-sm text-muted-foreground">Loading live MySQL data…</p>;
  if (query.isError || !query.data)
    return (
      <div role="alert" className="space-y-3 text-sm text-destructive">
        <p>{query.error?.message ?? "Unable to load live MySQL data."}</p>
        <a href="/admin/database-health" className="underline">
          Open SQL Health
        </a>
      </div>
    );
  const { title, columns, total, labels, filterOptions = {} } = query.data;
  const currentPage = query.data.page ?? page;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  return (
    <SectionCard title={title} subtitle={description} bodyClassName="p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
        <label className="relative min-w-64 flex-1 max-w-md">
          <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
          <input
            aria-label="Search table"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(0);
            }}
            placeholder="Search every column…"
            className="w-full rounded-md border border-input bg-background py-2 pl-9 pr-3 text-sm"
          />
        </label>
        {toolbar}
        {editableGrid && (
          <span className="flex flex-wrap items-center gap-2">
            {editMode && dirty && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveEdits()}
                className="rounded-md bg-brand-blue px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {saving ? "Saving…" : "Save"}
              </button>
            )}
            {editMode && (
              <span className="inline-flex overflow-hidden rounded-md border border-border">
                {(
                  [
                    ["green", "Green", "bg-emerald-400"],
                    ["yellow", "Yellow", "bg-amber-300"],
                    ["red", "Red", "bg-rose-400"],
                  ] as const
                ).map(([color, label, swatch]) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Highlight ${label}`}
                    title={`Highlight selected rows ${label.toLowerCase()}`}
                    disabled={!editingRows.length}
                    onClick={() => paintRows(color)}
                    className="inline-flex items-center gap-1 px-2 py-2 text-sm disabled:opacity-40"
                  >
                    <span className={`size-3 rounded-sm ${swatch}`} />
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  aria-label="Remove highlight"
                  title="Remove the highlight from the selected rows"
                  disabled={
                    !editingRows.some((id) => {
                      const row = shown.find((item) => String(item["id"]) === id);
                      return Boolean(row && fieldValue(row, "highlight"));
                    })
                  }
                  onClick={() => paintRows("")}
                  className="inline-flex items-center border-l border-border px-2 py-2 text-sm disabled:opacity-40"
                >
                  Remove
                </button>
              </span>
            )}
            {editMode && (
              <button
                type="button"
                onClick={() => (dirty ? setDiscardAsk(true) : leaveEditMode())}
                className="rounded-md border border-border px-3 py-2 text-sm"
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              aria-pressed={editMode}
              onClick={() => (editMode ? (dirty ? setDiscardAsk(true) : leaveEditMode()) : setEditMode(true))}
              className={`rounded-md px-3 py-2 text-sm font-medium ${editMode ? "bg-foreground text-background" : "border border-border"}`}
            >
              {editMode ? "Editing" : "Edit"}
            </button>
          </span>
        )}
        {(search || from || Object.values(filters).some(Boolean)) && (
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setDebouncedSearch("");
              setRangeDays(0);
              setFilters({});
              setPage(0);
            }}
            className="rounded-md border border-border px-3 py-2 text-sm"
          >
            Clear filters
          </button>
        )}
        <button
          type="button"
          onClick={() => void exportCsv().catch(() => setExportError("Export failed. Try again."))}
          className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm"
        >
          <Download className="size-4" />
          Export CSV
        </button>
      </div>
      {exportError && (
        <p role="alert" className="p-3 text-destructive">
          {exportError}
        </p>
      )}
      {saveError && (
        <p role="alert" className="px-4 pb-3 text-sm text-destructive">
          {saveError}
        </p>
      )}
      {editMode && (
        <p className="px-4 pb-3 text-xs text-muted-foreground">
          Double-click a cell to edit that row. Edited rows stay selected. Comments save on their own when you click outside the cell.
        </p>
      )}
      <div className="max-w-full overflow-x-auto" aria-busy={query.isFetching}>
        <table className="w-full min-w-max text-sm" data-testid="live-data-table">
          <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
            <tr>
              {columns.map((column) => {
                const header = labels?.[column] ?? column;
                return (
                  <th key={column} className="px-3 pt-3">
                    {isSerialColumn(column) ? (
                      <span className="font-semibold">{header}</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggleSort(column)}
                        className="font-semibold hover:text-foreground"
                        aria-label={`Sort by ${header}`}
                      >
                        {header}
                        {sort === column ? (dir === "asc" ? " ↑" : " ↓") : " ↕"}
                      </button>
                    )}
                  </th>
                );
              })}
              {rowActions && <th className="px-3 pt-3 font-semibold">Actions</th>}
            </tr>
            <tr>
              {columns.map((column) =>
                isSerialColumn(column) ? (
                  <th key={column} className="px-3 pb-3 pt-2" />
                ) : (
                  <th key={column} className="px-3 pb-3 pt-2">
                    {isDropdownColumn(column) ? (
                      <select
                        aria-label={`Filter ${labels?.[column] ?? column}`}
                        value={filters[column] ?? ""}
                        onChange={(event) => setFilter(column, event.target.value)}
                        className="w-40 rounded border border-input bg-background px-2 py-1 font-normal text-foreground"
                      >
                        <option value="">All {labels?.[column] ?? column}</option>
                        {(column.toLowerCase() === "country"
                          ? countryFilterOptions([
                              ...(filterOptions[column] ?? []),
                              ...(filters[column] ? [filters[column]!] : []),
                            ])
                          : Array.from(
                              new Set([
                                ...(filterOptions[column] ?? []),
                                ...(filters[column] ? [filters[column]!] : []),
                              ]),
                            )
                        ).map((value) => (
                          <option key={value} value={value}>
                            {value}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        aria-label={`Filter ${labels?.[column] ?? column}`}
                        value={filters[column] ?? ""}
                        onChange={(event) => {
                          setFilter(column, event.target.value);
                        }}
                        placeholder="Filter…"
                        className="w-32 rounded border border-input bg-background px-2 py-1 font-normal text-foreground placeholder:text-muted-foreground placeholder:opacity-100"
                      />
                    )}
                  </th>
                ),
              )}
              {rowActions && <th className="px-3 pb-3 pt-2" />}
            </tr>
          </thead>
          <tbody>
            {shown.map((row, index) => {
              const id = String(row["id"] ?? row["ID"] ?? index);
              const selected = editingRows.includes(id) || dirtyIds.includes(id);
              const open = editMode && editingRows.includes(id);
              const tint = fieldValue(row, "highlight");
              const tintClass =
                tint === "green" ? "bg-emerald-200" : tint === "yellow" ? "bg-amber-200" : tint === "red" ? "bg-rose-200" : "";
              const edgeClass =
                tint === "green"
                  ? "border-l-[6px] border-l-emerald-600"
                  : tint === "yellow"
                    ? "border-l-[6px] border-l-amber-500"
                    : tint === "red"
                      ? "border-l-[6px] border-l-rose-600"
                      : "";
              const countryValue = fieldValue(row, "country");
              const stateValue = fieldValue(row, "state");
              return (
                <tr
                  key={id}
                  className={`border-t border-border ${tintClass} ${selected ? "ring-2 ring-inset ring-sky-500" : "hover:bg-accent/40"}`}
                >
                  {columns.map((column) => {
                    const header = labels?.[column] ?? column;
                    const openEditor = () => {
                      if (!editMode || column === "comment" || column === "srNo" || column === "publicId") return;
                      setEditingRows((current) => (current.includes(id) ? current : [...current, id]));
                    };
                    let content: ReactNode = display(row[column]);
                    if (column === "comment") {
                      content =
                        commentEdit?.id === id ? (
                          <textarea
                            autoFocus
                            aria-label="Edit comment"
                            value={commentEdit.value}
                            onChange={(event) => setCommentEdit({ id, value: event.target.value })}
                            onBlur={(event) => void saveComment(id, event.currentTarget.value)}
                            className="min-h-16 w-56 rounded border border-input bg-transparent px-2 py-1"
                          />
                        ) : (
                          <span
                            className="block min-w-32 cursor-text"
                            title="Double-click to comment"
                            onDoubleClick={(event) => {
                              event.stopPropagation();
                              setCommentEdit({ id, value: plain(row["comment"]) });
                            }}
                          >
                            {display(row["comment"])}
                          </span>
                        );
                    } else if (open && (column === "createdAt" || column === "updatedAt")) {
                      content = (
                        <input
                          type="datetime-local"
                          step={1}
                          aria-label={`Edit ${header}`}
                          value={toDateTimeLocal(fieldValue(row, column))}
                          onChange={(event) => changeDraft(row, { [column]: fromDateTimeLocal(event.target.value) })}
                          className="rounded border border-input bg-transparent px-2 py-1"
                        />
                      );
                    } else if (open && ["category", "country", "state", "city", "status"].includes(column)) {
                      const choices =
                        column === "status"
                          ? ["active", "inactive"]
                          : column === "category"
                            ? categoryNames
                            : column === "country"
                              ? [...new Set(places.map((place) => place.country))]
                              : column === "state"
                                ? [...new Set(places.filter((place) => place.country === countryValue).map((place) => place.state))]
                                : [...new Set(places.filter((place) => place.country === countryValue && place.state === stateValue).map((place) => place.city))];
                      const current = fieldValue(row, column);
                      const options = current && !choices.includes(current) ? [current, ...choices] : choices;
                      content = (
                        <select
                          aria-label={`Edit ${header}`}
                          value={current}
                          onChange={(event) => {
                            const value = event.target.value;
                            if (column === "country") changeDraft(row, { country: value, state: "", city: "" });
                            else if (column === "state") changeDraft(row, { state: value, city: "" });
                            else changeDraft(row, { [column]: value });
                          }}
                          className="w-40 rounded border border-input bg-transparent px-2 py-1"
                        >
                          <option value="">Select</option>
                          {options.filter(Boolean).map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      );
                    } else if (open && column !== "srNo" && column !== "publicId") {
                      content = (
                        <input
                          aria-label={`Edit ${header}`}
                          value={fieldValue(row, column)}
                          placeholder={column === "googleRating" || column === "yelpRating" ? "4.8 (43)" : ""}
                          onChange={(event) => changeDraft(row, { [column]: event.target.value })}
                          className="w-full min-w-32 rounded border border-input bg-transparent px-2 py-1"
                        />
                      );
                    } else if (!open && column === "website") {
                      const href = websiteHref(row[column]);
                      content = href ? (
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-brand-blue hover:underline"
                        >
                          {display(row[column])}
                        </a>
                      ) : (
                        display(row[column])
                      );
                    } else if (!editMode && module === "businesses" && column === "businessName" && row["id"]) {
                      content = (
                        <Link
                          className="text-brand-blue hover:underline"
                          to="/businesses/$businessId"
                          params={{ businessId: String(row["id"]) }}
                        >
                          {display(row[column])}
                        </Link>
                      );
                    } else if (editMode && column !== "comment") {
                      content = fieldValue(row, column) || "—";
                    }
                    return (
                      <td
                        key={column}
                        className={`whitespace-nowrap px-3 py-3 align-top ${tintClass} ${column === columns[0] ? edgeClass : ""}`}
                        onDoubleClick={openEditor}
                      >
                        <span className="block" title={display(row[column])}>
                          {content}
                        </span>
                      </td>
                    );
                  })}
                  {rowActions && (
                    <td className="whitespace-nowrap px-3 py-3">
                      {rowActions(row, () => void query.refetch())}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        {!shown.length && (
          <p data-testid="no-results" className="p-10 text-center text-sm text-muted-foreground">
            No live records match the current filters.
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-xs text-muted-foreground">
        <span>
          Showing{" "}
          {total
            ? `${currentPage * pageSize + 1}–${Math.min(total, (currentPage + 1) * pageSize)}`
            : "0"}{" "}
          of {total.toLocaleString()} records
        </span>
        <div className="flex items-center gap-3">
          <label>
            Rows{" "}
            <select
              aria-label="Rows per page"
              value={pageSize}
              onChange={(event) => {
                setPageSize(Number(event.target.value));
                setPage(0);
              }}
              className="rounded border border-border bg-card p-1"
            >
              {[10, 25, 50, 100].map((size) => (
                <option key={size}>{size}</option>
              ))}
            </select>
          </label>
          <button
            aria-label="Previous page"
            disabled={!currentPage || query.isFetching}
            onClick={() => setPage(Math.max(0, currentPage - 1))}
            className="rounded border p-1 disabled:opacity-40"
          >
            <ChevronLeft className="size-4" />
          </button>
          <span>
            {currentPage + 1} / {pageCount}
          </span>
          <button
            aria-label="Next page"
            disabled={currentPage >= pageCount - 1 || query.isFetching}
            onClick={() => setPage(Math.min(pageCount - 1, currentPage + 1))}
            className="rounded border p-1 disabled:opacity-40"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>
      {refreshAsk && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="refresh-title" className="w-full max-w-md rounded-lg border border-border bg-card p-5 shadow-lg">
            <h2 id="refresh-title" className="text-base font-semibold">
              Unsaved edits
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              You have unsaved edits. If you refresh this page, all of those edits will be lost. Choose OK to refresh, or Cancel to stay on this page.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setRefreshAsk(false)} className="rounded-md border border-border px-3 py-2 text-sm">
                Cancel
              </button>
              <button type="button" onClick={() => window.location.reload()} className="rounded-md bg-brand-blue px-3 py-2 text-sm font-medium text-white">
                OK
              </button>
            </div>
          </div>
        </div>
      )}
      {discardAsk && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="discard-title" className="w-full max-w-md rounded-lg border border-border bg-card p-5 shadow-lg">
            <h2 id="discard-title" className="text-base font-semibold">
              Leave edit mode
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              You have unsaved edits. If you leave edit mode now, all of those edits will be lost.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setDiscardAsk(false)} className="rounded-md border border-border px-3 py-2 text-sm">
                Cancel
              </button>
              <button type="button" onClick={leaveEditMode} className="rounded-md bg-brand-blue px-3 py-2 text-sm font-medium text-white">
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </SectionCard>
  );
}
