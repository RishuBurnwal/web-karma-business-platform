import { useState } from "react";

export function IssueActions({
  row,
  refresh,
}: {
  row: Record<string, unknown>;
  refresh: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (String(row["Status"]) !== "open")
    return <span className="text-xs text-muted-foreground">Resolved</span>;

  const save = async () => {
    setBusy(true);
    setError("");
    const response = await fetch(
      `/api/data-quality/issues/${row["Business_ID"]}/${row["Missing_Field"]}`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ value }),
      },
    );
    setBusy(false);
    if (response.ok) {
      setEditing(false);
      refresh();
      window.dispatchEvent(new Event("data-quality-updated"));
    } else setError(((await response.json()) as { error?: string }).error ?? "Update failed.");
  };

  return editing ? (
    <span className="flex min-w-72 flex-col gap-1">
      <span className="flex gap-1">
        <input
          autoFocus
          aria-label={`Value for ${row["Missing_Field"]}`}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={
            row["Missing_Field"] === "locality_id"
              ? "Existing locality ID"
              : `Enter ${row["Missing_Field"]}`
          }
          className="min-w-48 rounded border border-input bg-background px-2 py-1"
        />
        <button
          disabled={busy || !value.trim()}
          onClick={() => void save()}
          className="rounded bg-brand-blue px-2 py-1 text-white disabled:opacity-50"
        >
          Save
        </button>
        <button
          onClick={() => setEditing(false)}
          className="rounded border border-border px-2 py-1"
        >
          Cancel
        </button>
      </span>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </span>
  ) : (
    <button onClick={() => setEditing(true)} className="rounded border border-border px-2 py-1">
      Update missing cell
    </button>
  );
}
